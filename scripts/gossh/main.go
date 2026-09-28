// gossh — klien SSH minimal untuk sesi cloud (kontainer tanpa openssh-client; apt/pip/npm/proxy.golang.org diblokir).
// Dibangun otomatis oleh scripts/cloud-setup.sh bila `ssh` tidak ada.
// Pakai:   gossh 'perintah'          unggah:  gossh 'cat > /tmp/x.tar' < x.tar
//
//	gossh -host browser 'perintah'   (host: memehunter [bawaan] | browser | IP Tailscale)
//	gossh -host browser -pindai      (cetak kunci host ed25519 lewat terowongan Tailscale, untuk disematkan di known_hosts)
//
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

// Alias host Tailscale. Server browser (pembaca X, P4 28 Sep 2026) ditambahkan laptop.
var aliasHost = map[string]string{"memehunter": "100.79.160.47", "browser": "100.110.122.97"}

// pipeConn membungkus stdin/stdout `tailscale nc` sebagai net.Conn.
type pipeConn struct {
	host string
	cmd  *exec.Cmd
	r    io.Reader
	w    io.WriteCloser
}

func (p *pipeConn) Read(b []byte) (int, error)       { return p.r.Read(b) }
func (p *pipeConn) Write(b []byte) (int, error)      { return p.w.Write(b) }
func (p *pipeConn) Close() error                     { p.w.Close(); return p.cmd.Process.Kill() }
func (p *pipeConn) LocalAddr() net.Addr              { return &net.TCPAddr{} }
func (p *pipeConn) RemoteAddr() net.Addr             { return &net.TCPAddr{IP: net.ParseIP(p.host), Port: 22} }
func (p *pipeConn) SetDeadline(time.Time) error      { return nil }
func (p *pipeConn) SetReadDeadline(time.Time) error  { return nil }
func (p *pipeConn) SetWriteDeadline(time.Time) error { return nil }

func gagal(pesan string, err error) {
	fmt.Fprintln(os.Stderr, "gossh:", pesan, err)
	os.Exit(255)
}

func main() {
	args := os.Args[1:]
	host, pindai := aliasHost["memehunter"], false
	for len(args) > 0 && strings.HasPrefix(args[0], "-") {
		switch {
		case args[0] == "-host" && len(args) > 1:
			host = args[1]
			if ip, ok := aliasHost[host]; ok {
				host = ip
			}
			args = args[2:]
		case args[0] == "-pindai":
			pindai, args = true, args[1:]
		default:
			fmt.Fprintln(os.Stderr, "pakai: gossh [-host memehunter|browser|IP] ['perintah' | -pindai]")
			os.Exit(2)
		}
	}
	if pindai {
		pindaiKunci(host)
		return
	}
	if len(args) < 1 {
		fmt.Fprintln(os.Stderr, "pakai: gossh [-host memehunter|browser|IP] 'perintah'")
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
	conn := sambung(host)
	cfg := &ssh.ClientConfig{
		User:            "root",
		Auth:            []ssh.AuthMethod{ssh.PublicKeys(signer)},
		HostKeyCallback: hostKeys,
		// Hanya ed25519, jenis kunci yang disematkan; jenis lain ditolak knownhosts sebagai "key mismatch".
		HostKeyAlgorithms: []string{ssh.KeyAlgoED25519},
		Timeout:           20 * time.Second,
	}
	c, chans, reqs, err := ssh.NewClientConn(conn, host+":22", cfg)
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
	if err := s.Run(strings.Join(args, " ")); err != nil {
		if e, ok := err.(*ssh.ExitError); ok {
			os.Exit(e.ExitStatus())
		}
		gagal("", err)
	}
}

// sambung membuka `tailscale nc host 22` (Tailscale userspace) sebagai net.Conn.
func sambung(host string) *pipeConn {
	cmd := exec.Command("tailscale", "--socket=/tmp/tailscaled.sock", "nc", host, "22")
	w, _ := cmd.StdinPipe()
	r, _ := cmd.StdoutPipe()
	cmd.Stderr = os.Stderr
	if err := cmd.Start(); err != nil {
		gagal("tailscale nc:", err)
	}
	return &pipeConn{host: host, cmd: cmd, r: r, w: w}
}

// pindaiKunci mencetak kunci host ed25519 yang ditawarkan server (tanpa login). Terowongan Tailscale sudah mengautentikasi
// node tujuan (WireGuard), jadi kunci yang terbaca di sini milik node itu; hasilnya disematkan ke scripts/gossh/known_hosts.
func pindaiKunci(host string) {
	var kunci ssh.PublicKey
	cfg := &ssh.ClientConfig{
		User:              "root",
		HostKeyAlgorithms: []string{ssh.KeyAlgoED25519},
		HostKeyCallback:   func(_ string, _ net.Addr, k ssh.PublicKey) error { kunci = k; return fmt.Errorf("cukup") },
		Timeout:           20 * time.Second,
	}
	_, _, _, _ = ssh.NewClientConn(sambung(host), host+":22", cfg)
	if kunci == nil {
		gagal("pindai: kunci host tidak terbaca dari", fmt.Errorf("%s", host))
	}
	fmt.Printf("%s %s", host, ssh.MarshalAuthorizedKey(kunci))
	fmt.Println("# sidik jari:", ssh.FingerprintSHA256(kunci))
}
