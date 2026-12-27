//go:build !windows

package main

import (
	"os"
	"path/filepath"
	"syscall"
)

var instanceLockFile *os.File

func acquireSingleInstance() bool {
	if err := os.MkdirAll(appBaseDir(), 0o755); err != nil {
		return true
	}
	f, err := os.OpenFile(filepath.Join(appBaseDir(), "launcher.lock"), os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return true
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		_ = f.Close()
		return false
	}
	instanceLockFile = f
	return true
}

func releaseSingleInstance() {
	if instanceLockFile != nil {
		_ = syscall.Flock(int(instanceLockFile.Fd()), syscall.LOCK_UN)
		_ = instanceLockFile.Close()
		instanceLockFile = nil
	}
}

func attachChildToJob(_ int) {}
