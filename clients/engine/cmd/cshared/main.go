package main

/*
#include <stdlib.h>
*/
import "C"
import (
	"unsafe"

	"dev.shuriko.vpn/engine/internal/hysteria2"
	"dev.shuriko.vpn/engine/internal/vless"
	"dev.shuriko.vpn/engine/internal/wireguard"
	"dev.shuriko.vpn/engine/pkg/api"
)

var controller = api.NewEngineController(map[api.Protocol]api.RunnerFactory{
	api.ProtocolWireGuard: wireguard.NewRunner,
	api.ProtocolVLESS:     vless.NewRunner,
	api.ProtocolHysteria2: hysteria2.NewRunner,
})

//export ShurikoEngineStart
func ShurikoEngineStart(configJSON *C.char) *C.char {
	if configJSON == nil {
		return C.CString("configJSON is null")
	}
	if err := controller.Start(C.GoString(configJSON), nil); err != nil {
		return C.CString(err.Error())
	}
	return nil
}

//export ShurikoEngineSwitch
func ShurikoEngineSwitch(configJSON *C.char) *C.char {
	if configJSON == nil {
		return C.CString("configJSON is null")
	}
	if err := controller.Switch(C.GoString(configJSON)); err != nil {
		return C.CString(err.Error())
	}
	return nil
}

//export ShurikoEngineStop
func ShurikoEngineStop() *C.char {
	if err := controller.Stop(); err != nil {
		return C.CString(err.Error())
	}
	return nil
}

//export ShurikoEngineGetStatsJSON
func ShurikoEngineGetStatsJSON() *C.char {
	return C.CString(controller.GetStatsJSON())
}

//export ShurikoEngineFreeString
func ShurikoEngineFreeString(ptr *C.char) {
	if ptr != nil {
		C.free(unsafe.Pointer(ptr))
	}
}

func main() {}
