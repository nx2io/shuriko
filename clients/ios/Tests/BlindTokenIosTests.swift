import Foundation

// Cross-platform test suite verifying BlindTokenIos.swift against the shared Kotlin/TS vector.json.
// Run on Linux or macOS:
//   swiftc clients/ios/ShurikoVpnIos/BlindTokenIos.swift clients/ios/Tests/BlindTokenIosTests.swift -o /tmp/blind-token-ios-tests && /tmp/blind-token-ios-tests clients/core/src/test/resources/vector.json

private struct SubVector: Decodable {
    let messageHex: String
    let infoUtf8: String
    let derivedExponentHex: String
    let tapeHex: [String]
    let preparedHex: String
    let blindedHex: String
    let invHex: String
    let blindSigHex: String
    let signatureHex: String
}

private struct SharedVector: Decodable {
    let publicKeyPem: String
    let n: String
    let messageHex: String
    let infoUtf8: String
    let derivedExponentHex: String
    let tapeHex: [String]
    let preparedHex: String
    let blindedHex: String
    let invHex: String
    let blindSigHex: String
    let signatureHex: String
    let paidVector: SubVector
}

private func hexToBytes(_ hex: String) -> [UInt8] {
    let chars = Array(hex)
    precondition(chars.count % 2 == 0, "Odd hex length")
    var out = [UInt8]()
    out.reserveCapacity(chars.count / 2)
    for i in stride(from: 0, to: chars.count, by: 2) {
        let byteStr = String(chars[i...i + 1])
        guard let byte = UInt8(byteStr, radix: 16) else {
            fatalError("Invalid hex byte: \(byteStr)")
        }
        out.append(byte)
    }
    return out
}

private func bytesToHex(_ bytes: [UInt8]) -> String {
    bytes.map { String(format: "%02x", $0) }.joined()
}

private func assertEqual<T: Equatable>(_ actual: T, _ expected: T, _ label: String) {
    if actual != expected {
        fputs("FAIL [\(label)]:\n  actual:   \(actual)\n  expected: \(expected)\n", stderr)
        exit(1)
    }
}

private func assertTrue(_ condition: Bool, _ label: String) {
    if !condition {
        fputs("FAIL [\(label)]: expected true\n", stderr)
        exit(1)
    }
}

private func verifyVectorCase(
    label: String,
    modulus: [UInt8],
    messageHex: String,
    infoUtf8: String,
    derivedExponentHex: String,
    tapeHex: [String],
    preparedHex: String,
    blindedHex: String,
    invHex: String,
    blindSigHex: String,
    signatureHex: String
) throws {
    let infoData = Data(infoUtf8.utf8)
    let messageData = Data(hexToBytes(messageHex))

    // 1. HKDF-SHA384 deriveExponent matches Kotlin/TS byte-for-byte
    let derived = BlindTokenIos.deriveExponent(modulusBytes: modulus, infoBytes: infoData)
    assertEqual(bytesToHex(derived), derivedExponentHex, "\(label): deriveExponent")

    // 2. Deterministic blinding matches Kotlin/TS byte-for-byte
    var tapeIndex = 0
    let prepared = try BlindTokenIos.blind(
        modulusBytes: modulus,
        message: messageData,
        infoBytes: infoData
    ) { expectedLen in
        assertTrue(tapeIndex < tapeHex.count, "\(label): tape exhausted")
        let next = hexToBytes(tapeHex[tapeIndex])
        tapeIndex += 1
        assertEqual(next.count, expectedLen, "\(label): tape length")
        return next
    }
    assertEqual(bytesToHex([UInt8](prepared.preparedMessage)), preparedHex, "\(label): preparedHex")
    assertEqual(bytesToHex(prepared.rInvBytes), invHex, "\(label): invHex")
    let actualBlinded = Data(base64Encoded: prepared.blindedMsgBase64)!
    assertEqual(bytesToHex([UInt8](actualBlinded)), blindedHex, "\(label): blindedHex")

    // 3. Verify r * rInv === 1 (mod n)
    let rBytes = hexToBytes(tapeHex[2])
    let prod = BigUInt2048.modMul(rBytes, prepared.rInvBytes, modulus: modulus)
    var one = [UInt8](repeating: 0, count: 256)
    one[255] = 1
    assertEqual(prod, one, "\(label): r * rInv mod n == 1")

    // 4. Finalize unblinds AND verifies locally
    let blindSigB64 = Data(hexToBytes(blindSigHex)).base64EncodedString()
    let unblindedB64 = try prepared.finalize(blindSigBase64: blindSigB64)
    let unblindedBytes = [UInt8](Data(base64Encoded: unblindedB64)!)
    assertEqual(bytesToHex(unblindedBytes), signatureHex, "\(label): signatureHex")

    // 5. Corrupted blind signature MUST fail local verification
    var corrupted = hexToBytes(blindSigHex)
    corrupted[0] ^= 0x01
    var threwVerificationError = false
    do {
        _ = try prepared.finalize(blindSigBase64: Data(corrupted).base64EncodedString())
    } catch let err as BlindTokenIosError {
        threwVerificationError = (err == .verificationFailed)
    }
    assertTrue(threwVerificationError, "\(label): corrupted blind signature rejected")

    // 6. Local verification rejects mismatched metadata info
    let wrongInfo = Data("{\"exp\":1800000001,\"kid\":\"1\",\"tier\":\"free\",\"v\":1}".utf8)
    assertTrue(
        !BlindTokenIos.verify(
            modulusBytes: modulus,
            signatureBytes: unblindedBytes,
            preparedMessage: prepared.preparedMessage,
            infoBytes: wrongInfo
        ),
        "\(label): mismatched info rejected by verify"
    )
}

@main
struct BlindTokenIosTestRunner {
    static func main() throws {
        let vectorPath = CommandLine.arguments.count > 1
            ? CommandLine.arguments[1]
            : "clients/core/src/test/resources/vector.json"
        let jsonData = try Data(contentsOf: URL(fileURLWithPath: vectorPath))
        let vector = try JSONDecoder().decode(SharedVector.self, from: jsonData)

        // Test 1: SPKI PEM parsing matches vector modulus
        let modulus = try BlindTokenIos.modulusFromPem(vector.publicKeyPem)
        assertEqual(bytesToHex(modulus), vector.n, "modulusFromPem")

        // Test 2: Free-tier shared vector
        try verifyVectorCase(
            label: "freeVector",
            modulus: modulus,
            messageHex: vector.messageHex,
            infoUtf8: vector.infoUtf8,
            derivedExponentHex: vector.derivedExponentHex,
            tapeHex: vector.tapeHex,
            preparedHex: vector.preparedHex,
            blindedHex: vector.blindedHex,
            invHex: vector.invHex,
            blindSigHex: vector.blindSigHex,
            signatureHex: vector.signatureHex
        )

        // Test 3: Paid-tier shared vector
        try verifyVectorCase(
            label: "paidVector",
            modulus: modulus,
            messageHex: vector.paidVector.messageHex,
            infoUtf8: vector.paidVector.infoUtf8,
            derivedExponentHex: vector.paidVector.derivedExponentHex,
            tapeHex: vector.paidVector.tapeHex,
            preparedHex: vector.paidVector.preparedHex,
            blindedHex: vector.paidVector.blindedHex,
            invHex: vector.paidVector.invHex,
            blindSigHex: vector.paidVector.blindSigHex,
            signatureHex: vector.paidVector.signatureHex
        )

        // Test 4: BigUInt2048.modInverse & gcd edge cases
        assertEqual(BigUInt2048.modInverse([0x03], modulus: [0x0B]), [0x04], "3^-1 mod 11 == 4")
        assertEqual(BigUInt2048.modInverse([0x02], modulus: [0x06]), nil, "non-coprime 2 mod 6 returns nil")
        assertEqual(BigUInt2048.modInverse([0x00], modulus: [0x0B]), nil, "0 mod 11 returns nil")
        assertTrue(!BigUInt2048.isCoprime([0x04], modulus: [0x06]), "gcd(4, 6) != 1")
        assertTrue(BigUInt2048.isCoprime([0x05], modulus: [0x06]), "gcd(5, 6) == 1")

        // Test 5: Rejection sampling skips zero, >= modulus, and non-coprime candidates
        let prefix = hexToBytes(vector.tapeHex[0])
        let salt = hexToBytes(vector.tapeHex[1])
        let validR = hexToBytes(vector.tapeHex[2])
        let zeroR = [UInt8](repeating: 0, count: 256)
        let maxR = [UInt8](repeating: 0xFF, count: 256)
        let candidates = [prefix, salt, zeroR, maxR, modulus, validR]
        var idx = 0
        let retryPrepared = try BlindTokenIos.blind(
            modulusBytes: modulus,
            message: Data(hexToBytes(vector.messageHex)),
            infoBytes: Data(vector.infoUtf8.utf8)
        ) { _ in
            defer { idx += 1 }
            return candidates[idx]
        }
        assertEqual(idx, candidates.count, "rejection loop consumed all invalid candidates")
        assertEqual(bytesToHex(retryPrepared.rInvBytes), vector.invHex, "rejection loop produced valid invHex")

        // Test 6: Live CSPRNG prepare() succeeds and derives valid 128-byte odd exponent
        let live = try BlindTokenIos.prepare(
            publicKeyPem: vector.publicKeyPem,
            infoBase64: Data(vector.infoUtf8.utf8).base64EncodedString()
        )
        assertEqual(live.exponentBytes.count, 128, "live derived exponent length")
        assertTrue((live.exponentBytes[127] & 0x01) == 1, "live derived exponent is odd")
        assertEqual(Data(base64Encoded: live.blindedMsgBase64)?.count, 256, "live blindedMsg length")

        print("PASS: all BlindTokenIos cross-platform vector tests succeeded!")
    }
}
