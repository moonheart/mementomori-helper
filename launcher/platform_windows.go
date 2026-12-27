//go:build windows

package main

import (
	"syscall"
	"unsafe"
)

var (
	kernel32DLL              = syscall.NewLazyDLL("kernel32.dll")
	procCreateMutexW         = kernel32DLL.NewProc("CreateMutexW")
	procCreateJobObjectW     = kernel32DLL.NewProc("CreateJobObjectW")
	procSetInformationJobObj = kernel32DLL.NewProc("SetInformationJobObject")
	procAssignProcessToJob   = kernel32DLL.NewProc("AssignProcessToJobObject")
	procOpenProcess          = kernel32DLL.NewProc("OpenProcess")
)

const (
	errorAlreadyExists            = 183
	jobObjectExtendedLimitInfo    = 9
	jobObjectLimitKillOnJobClose  = 0x2000
	processSetQuotaTerminateFlags = 0x0101 // PROCESS_TERMINATE | PROCESS_SET_QUOTA
)

type ioCounters struct {
	ReadOperationCount  uint64
	WriteOperationCount uint64
	OtherOperationCount uint64
	ReadTransferCount   uint64
	WriteTransferCount  uint64
	OtherTransferCount  uint64
}

type jobObjectBasicLimitInformation struct {
	PerProcessUserTimeLimit int64
	PerJobUserTimeLimit     int64
	LimitFlags              uint32
	MinimumWorkingSetSize   uintptr
	MaximumWorkingSetSize   uintptr
	ActiveProcessLimit      uint32
	Affinity                uintptr
	PriorityClass           uint32
	SchedulingClass         uint32
}

type jobObjectExtendedLimitInformation struct {
	BasicLimitInformation jobObjectBasicLimitInformation
	IoInfo                ioCounters
	ProcessMemoryLimit    uintptr
	JobMemoryLimit        uintptr
	PeakProcessMemoryUsed uintptr
	PeakJobMemoryUsed     uintptr
}

var (
	instanceMutexHandle syscall.Handle
	childJobHandle      syscall.Handle
)

// acquireSingleInstance returns false if another Helper Launcher instance is already running.
func acquireSingleInstance() bool {
	name, err := syscall.UTF16PtrFromString(`Local\HelperLauncherSingleInstance`)
	if err != nil {
		return true
	}
	h, _, callErr := procCreateMutexW.Call(0, 0, uintptr(unsafe.Pointer(name)))
	if h == 0 {
		return true
	}
	if errno, ok := callErr.(syscall.Errno); ok && errno == errorAlreadyExists {
		_ = syscall.CloseHandle(syscall.Handle(h))
		return false
	}
	instanceMutexHandle = syscall.Handle(h)
	return true
}

func releaseSingleInstance() {
	if instanceMutexHandle != 0 {
		_ = syscall.CloseHandle(instanceMutexHandle)
		instanceMutexHandle = 0
	}
}

func initChildJobObject() {
	if childJobHandle != 0 {
		return
	}
	h, _, _ := procCreateJobObjectW.Call(0, 0)
	if h == 0 {
		return
	}
	var info jobObjectExtendedLimitInformation
	info.BasicLimitInformation.LimitFlags = jobObjectLimitKillOnJobClose
	ok, _, _ := procSetInformationJobObj.Call(
		h,
		jobObjectExtendedLimitInfo,
		uintptr(unsafe.Pointer(&info)),
		unsafe.Sizeof(info),
	)
	if ok == 0 {
		_ = syscall.CloseHandle(syscall.Handle(h))
		return
	}
	childJobHandle = syscall.Handle(h)
}

// attachChildToJob binds a child PID to a KILL_ON_JOB_CLOSE Job Object so the
// backend never stays orphaned if the launcher is force-killed.
func attachChildToJob(pid int) {
	initChildJobObject()
	if childJobHandle == 0 || pid <= 0 {
		return
	}
	procH, _, _ := procOpenProcess.Call(processSetQuotaTerminateFlags, 0, uintptr(pid))
	if procH == 0 {
		return
	}
	defer syscall.CloseHandle(syscall.Handle(procH))
	_, _, _ = procAssignProcessToJob.Call(uintptr(childJobHandle), procH)
}
