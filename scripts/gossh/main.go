// gossh — klien SSH minimal untuk sesi cloud (kontainer tanpa openssh-client; apt/pip/npm/proxy.golang.org diblokir).
// Dibangun otomatis oleh scripts/cloud-setup.sh bila `ssh` tidak ada.
// Pakai:   gossh 'perintah'          unggah:  gossh 'cat > /tmp/x.tar' < x.tar
// Lewat `tailscale nc` (Tailscale userspace, soket /tmp/tailscaled.sock), kunci ~/.ssh/claude_key, user root.
// Kunci host server DISEMATKAN (scripts/gossh/known_hosts); bila server ganti kunci host, perbarui berkas itu dari laptop.
package main

import (
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

const host = "100.79.160.47"

// pipeConn membungkus stdin/stdout `tailscale nc` sebagai net.Conn.
type pipeConn struct {
	cmd *exec.Cmd
	r   io.Reader
	w   io.WriteCloser
}

func (p *pipeConn) Read(b []byte) (int, error)       { return p.r.Read(b) }
func (p *pipeConn) Write(b []byte) (int, error)      { return p.w.Write(b) }
func (p *pipeConn) Close() error                     { p.w.Close(); return p.cmd.Process.Kill() }
func (p *pipeConn) LocalAddr() net.Addr              { return &net.TCPAddr{} }
func (p *pipeConn) RemoteAddr() net.Addr             { return &net.TCPAddr{IP: net.ParseIP(host), Port: 22} }
func (p *pipeConn) SetDeadline(time.Time) error      { return nil }
func (p *pipeConn) SetReadDeadline(time.Time) error  { return nil }
func (p *pipeConn) SetWriteDeadline(time.Time) error { return nil }

func gagal(pesan string, err error) {
	fmt.Fprintln(os.Stderr, "gossh:", pesan, err)
	os.Exit(255)
}

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "pakai: gossh 'perintah'")
		os.Exit(2)
	}
	home, _ := os.UserHomeDir()
	key, err := os.ReadFile(filepath.Join(home, ".ssh", "claude_key"))
	if err != nil {
		gagal("baca kunci:", err)
	}
	signer, err := ssh.ParsePrivateKey(key)
	if err != nil {
		gagal("kunci:", err)
	}
	hostKeys, err := knownhosts.New(filepath.Join(home, ".ssh", "mch_known_hosts"))
	if err != nil {
		gagal("known_hosts:", err)
	}
	cmd := exec.Command("tailscale", "--socket=/tmp/tailscaled.sock", "nc", host, "22")
	w, _ := cmd.StdinPipe()
	r, _ := cmd.StdoutPipe()
	cmd.Stderr = os.Stderr
	if err := cmd.Start(); err != nil {
		gagal("tailscale nc:", err)
	}
	cfg := &ssh.ClientConfig{
		User:            "root",
		Auth:            []ssh.AuthMethod{ssh.PublicKeys(signer)},
		HostKeyCallback: hostKeys,
		// Hanya ed25519, jenis kunci yang disematkan; jenis lain ditolak knownhosts sebagai "key mismatch".
		HostKeyAlgorithms: []string{ssh.KeyAlgoED25519},
		Timeout:           20 * time.Second,
	}
	c, chans, reqs, err := ssh.NewClientConn(&pipeConn{cmd: cmd, r: r, w: w}, host+":22", cfg)
	if err != nil {
		gagal("ssh:", err)
	}
	client := ssh.NewClient(c, chans, reqs)
	defer client.Close()
	s, err := client.NewSession()
	if err != nil {
		gagal("sesi:", err)
	}
	s.Stdout, s.Stderr, s.Stdin = os.Stdout, os.Stderr, os.Stdin
	if err := s.Run(strings.Join(os.Args[1:], " ")); err != nil {
		if e, ok := err.(*ssh.ExitError); ok {
			os.Exit(e.ExitStatus())
		}
		gagal("", err)
	}
}
