.PHONY: all test test-vless-xray license-audit memcheck desktop-linux build-helper build-helper-macos build-helper-windows desktop-macos desktop-windows android-aar ios-xcframework clean

BUILD_DIR ?= build
LDFLAGS := -s -w

all: test

test:
	go test -race -count=1 ./...

# Run full test suite including live Xray-core VLESS+REALITY+Vision integration test
# when SHURIKO_TEST_XRAY_BIN=/path/to/xray is set.
test-vless-xray:
	go test -v -count=1 ./internal/vless/...

license-audit:
	python3 scripts/license_audit.py

memcheck:
	go run ./cmd/memcheck

desktop-linux: build-helper
	mkdir -p $(BUILD_DIR)/linux
	CGO_ENABLED=1 go build -buildmode=c-shared -trimpath -ldflags="$(LDFLAGS)" \
		-o $(BUILD_DIR)/linux/libshuriko_engine.so ./cmd/cshared

build-helper:
	mkdir -p $(BUILD_DIR)/app-resources/linux
	CGO_ENABLED=0 go build -trimpath -ldflags="$(LDFLAGS)" \
		-o $(BUILD_DIR)/app-resources/linux/shuriko-helper ./cmd/shuriko-helper

build-helper-macos:
	mkdir -p $(BUILD_DIR)/app-resources/macos
	CGO_ENABLED=0 go build -trimpath -ldflags="$(LDFLAGS)" \
		-o $(BUILD_DIR)/app-resources/macos/shuriko-helper ./cmd/shuriko-helper

build-helper-windows:
	mkdir -p $(BUILD_DIR)/app-resources/windows
	CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="$(LDFLAGS)" \
		-o $(BUILD_DIR)/app-resources/windows/shuriko-helper.exe ./cmd/shuriko-helper

desktop-macos: build-helper-macos
	mkdir -p $(BUILD_DIR)/macos
	CGO_ENABLED=1 go build -buildmode=c-shared -trimpath -ldflags="$(LDFLAGS)" \
		-o $(BUILD_DIR)/macos/libshuriko_engine.dylib ./cmd/cshared

desktop-windows: build-helper-windows
	mkdir -p $(BUILD_DIR)/windows
	CGO_ENABLED=1 GOOS=windows GOARCH=amd64 go build -buildmode=c-shared -trimpath -ldflags="$(LDFLAGS)" \
		-o $(BUILD_DIR)/windows/shuriko_engine.dll ./cmd/cshared

android-aar:
	mkdir -p $(BUILD_DIR)/android
	gomobile bind -target=android/arm64,android/amd64 -androidapi=26 -trimpath -ldflags="$(LDFLAGS)" \
		-javapkg=dev.shuriko.vpn.engine \
		-o $(BUILD_DIR)/android/shuriko-engine.aar ./pkg/mobile

ios-xcframework:
	mkdir -p $(BUILD_DIR)/ios
	gomobile bind -target=ios,iossimulator -iosversion=15.0 -trimpath -ldflags="$(LDFLAGS)" \
		-prefix=Shuriko \
		-o $(BUILD_DIR)/ios/ShurikoEngine.xcframework ./pkg/mobile

clean:
	rm -rf $(BUILD_DIR)
