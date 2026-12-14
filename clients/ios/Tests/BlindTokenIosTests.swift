import Foundation

// Cross-platform test suite verifying BlindTokenIos.swift against the shared Kotlin/TS vector.json.
// Run on Linux or macOS:
//   swiftc -O clients/ios/ShurikoVpnIos/BlindTokenIos.swift clients/ios/ShurikoVpnIos/IosKillSwitchAndRecovery.swift clients/ios/Tests/IosTestHelpers.swift clients/ios/Tests/BlindTokenIosTests.swift -o /tmp/blind-token-ios-tests && /tmp/blind-token-ios-tests clients/core/src/test/resources/vector.json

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
    assertThrowsError(BlindTokenIosError.verificationFailed, "\(label): corrupted blind signature rejected") {
        _ = try prepared.finalize(blindSigBase64: Data(corrupted).base64EncodedString())
    }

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
        assertEqual(BigUInt2048.modInverse([0x01], modulus: [0x01]), nil, "mod 1 returns nil")
        assertEqual(BigUInt2048.modInverse([0x01], modulus: [0x00]), nil, "mod 0 returns nil")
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
        let infoB64 = Data(vector.infoUtf8.utf8).base64EncodedString()
        let live = try BlindTokenIos.prepare(
            publicKeyPem: vector.publicKeyPem,
            infoBase64: infoB64
        )
        assertEqual(live.exponentBytes.count, 128, "live derived exponent length")
        assertTrue((live.exponentBytes[127] & 0x01) == 1, "live derived exponent is odd")
        assertEqual(Data(base64Encoded: live.blindedMsgBase64)?.count, 256, "live blindedMsg length")

        // Test 7: prepareBatch produces unique tokens and enforces 1...6 count bounds
        let batch = try BlindTokenIos.prepareBatch(
            publicKeyPem: vector.publicKeyPem,
            infoBase64: infoB64,
            count: 6
        )
        assertEqual(batch.count, 6, "prepareBatch count 6")
        assertEqual(Set(batch.map { $0.preparedMessage }).count, 6, "prepareBatch unique preparedMessage")
        assertEqual(Set(batch.map { $0.blindedMsgBase64 }).count, 6, "prepareBatch unique blindedMsg")
        assertThrowsError(BlindTokenIosError.invalidInput, "prepareBatch rejects count 0") {
            _ = try BlindTokenIos.prepareBatch(publicKeyPem: vector.publicKeyPem, infoBase64: infoB64, count: 0)
        }
        assertThrowsError(BlindTokenIosError.invalidInput, "prepareBatch rejects count 7") {
            _ = try BlindTokenIos.prepareBatch(publicKeyPem: vector.publicKeyPem, infoBase64: infoB64, count: 7)
        }
        assertThrowsError(BlindTokenIosError.invalidSpkiPem, "prepareBatch rejects invalid base64 info") {
            _ = try BlindTokenIos.prepareBatch(publicKeyPem: vector.publicKeyPem, infoBase64: "!!!not-base64!!!", count: 2)
        }
        assertThrowsError(BlindTokenIosError.invalidSpkiPem, "prepare rejects invalid base64 info") {
            _ = try BlindTokenIos.prepare(publicKeyPem: vector.publicKeyPem, infoBase64: "!!!not-base64!!!")
        }

        // Test 8: modulusFromPem accepts raw Base64 DER and rejects malformed / non-2048-bit keys
        let rawDerBase64 = vector.publicKeyPem
            .replacingOccurrences(of: "-----BEGIN PUBLIC KEY-----", with: "")
            .replacingOccurrences(of: "-----END PUBLIC KEY-----", with: "")
            .components(separatedBy: .whitespacesAndNewlines)
            .joined()
        assertEqual(try BlindTokenIos.modulusFromPem(rawDerBase64), modulus, "modulusFromPem accepts raw Base64 DER")
        assertThrowsError(BlindTokenIosError.invalidSpkiPem, "modulusFromPem rejects invalid base64") {
            _ = try BlindTokenIos.modulusFromPem("%%%invalid%%%")
        }
        assertThrowsError(BlindTokenIosError.invalidSpkiPem, "modulusFromPem rejects truncated DER") {
            _ = try BlindTokenIos.modulusFromPem(Data([0x30, 0x03, 0x30]).base64EncodedString())
        }
        // Build minimal SPKI DER with 128-byte (1024-bit) modulus -> invalidModulusLength
        let shortModulus = [UInt8](repeating: 0x81, count: 128)
        let rsaSeq: [UInt8] = [0x30, 0x81, 0x86, 0x02, 0x81, 0x80] + shortModulus + [0x02, 0x03, 0x01, 0x00, 0x01]
        let bitStr: [UInt8] = [0x03, 0x81, 0x8A, 0x00] + rsaSeq
        let algId: [UInt8] = [0x30, 0x00]
        let spkiBody = algId + bitStr
        let shortSpki: [UInt8] = [0x30, 0x81, UInt8(spkiBody.count)] + spkiBody
        assertThrowsError(BlindTokenIosError.invalidModulusLength, "modulusFromPem rejects 1024-bit modulus") {
            _ = try BlindTokenIos.modulusFromPem(Data(shortSpki).base64EncodedString())
        }

        // Test 9: blind() input validation
        assertThrowsError(BlindTokenIosError.invalidModulusLength, "blind rejects short modulus") {
            _ = try BlindTokenIos.blind(modulusBytes: [UInt8](repeating: 0x80, count: 128), message: Data(repeating: 1, count: 32), infoBytes: Data()) { _ in [] }
        }
        var zeroMsbMod = modulus
        zeroMsbMod[0] &= 0x7F
        assertThrowsError(BlindTokenIosError.invalidModulusLength, "blind rejects modulus with MSB=0") {
            _ = try BlindTokenIos.blind(modulusBytes: zeroMsbMod, message: Data(repeating: 1, count: 32), infoBytes: Data()) { _ in [] }
        }
        assertThrowsError(BlindTokenIosError.invalidMessageLength, "blind rejects non-32-byte message") {
            _ = try BlindTokenIos.blind(modulusBytes: modulus, message: Data(repeating: 1, count: 31), infoBytes: Data()) { _ in [] }
        }
        assertThrowsError(BlindTokenIosError.invalidInput, "blind rejects wrong prefix length from RNG") {
            _ = try BlindTokenIos.blind(modulusBytes: modulus, message: Data(repeating: 1, count: 32), infoBytes: Data()) { _ in [0x01] }
        }

        // Test 10: finalize() & verify() replay, tampering, and boundary checks
        assertThrowsError(BlindTokenIosError.invalidSignatureLength, "finalize rejects invalid base64") {
            _ = try retryPrepared.finalize(blindSigBase64: "not-valid-base64!")
        }
        assertThrowsError(BlindTokenIosError.invalidSignatureLength, "finalize rejects short blindSig") {
            _ = try retryPrepared.finalize(blindSigBase64: Data(repeating: 0x01, count: 128).base64EncodedString())
        }
        assertThrowsError(BlindTokenIosError.verificationFailed, "finalize rejects blindSig >= modulus") {
            _ = try retryPrepared.finalize(blindSigBase64: Data(modulus).base64EncodedString())
        }
        // Replaying the valid free-vector blindSig against a freshly blinded token with different preparedMessage must fail
        let freeBlindSigB64 = Data(hexToBytes(vector.blindSigHex)).base64EncodedString()
        assertThrowsError(BlindTokenIosError.verificationFailed, "finalize rejects replayed blindSig for different prepared token") {
            _ = try live.finalize(blindSigBase64: freeBlindSigB64)
        }
        var tamperedSig = hexToBytes(vector.signatureHex)
        tamperedSig[255] ^= 0x01
        assertTrue(
            !BlindTokenIos.verify(
                modulusBytes: modulus,
                signatureBytes: tamperedSig,
                preparedMessage: retryPrepared.preparedMessage,
                infoBytes: Data(vector.infoUtf8.utf8)
            ),
            "verify rejects single-bit tampered signature"
        )
        assertTrue(
            !BlindTokenIos.verify(
                modulusBytes: modulus,
                signatureBytes: modulus,
                preparedMessage: retryPrepared.preparedMessage,
                infoBytes: Data(vector.infoUtf8.utf8)
            ),
            "verify rejects signature >= modulus"
        )
        assertTrue(
            !BlindTokenIos.verify(
                modulusBytes: modulus,
                signatureBytes: [0x01, 0x02],
                preparedMessage: retryPrepared.preparedMessage,
                infoBytes: Data(vector.infoUtf8.utf8)
            ),
            "verify rejects short signature"
        )

        // Test 11: BigUInt2048 arithmetic edge cases
        assertTrue(BigUInt2048.isZero([]), "empty byte array isZero")
        assertTrue(BigUInt2048.isZero([0x00, 0x00]), "all-zero byte array isZero")
        assertTrue(!BigUInt2048.isZero([0x00, 0x01]), "non-zero byte array !isZero")
        assertEqual(BigUInt2048.compare([0x00, 0x05], [0x05]), 0, "compare ignores leading zeros")
        assertEqual(BigUInt2048.compare([0x04], [0x05]), -1, "compare less")
        assertEqual(BigUInt2048.compare([0x06], [0x05]), 1, "compare greater")
        assertEqual(BigUInt2048.modAdd([0x08], [0x05], modulus: [0x0B]), [0x02], "8 + 5 mod 11 == 2")
        assertEqual(BigUInt2048.modExp([0x05], exponent: [0x00], modulus: [0x0B]), [0x01], "5^0 mod 11 == 1")
        assertEqual(BigUInt2048.modExp([0x00], exponent: [0x03], modulus: [0x0B]), [0x00], "0^3 mod 11 == 0")
        assertEqual(BigUInt2048.modExp([0x05], exponent: [0x01], modulus: [0x01]), [0x00], "5^1 mod 1 == 0")

        // Test 12: Error descriptions are populated
        let allErrors: [BlindTokenIosError] = [
            .invalidSpkiPem, .invalidModulusLength, .invalidMessageLength,
            .invalidInput, .invalidSignatureLength, .randomGenerationFailed, .verificationFailed
        ]
        for err in allErrors {
            assertTrue(!(err.errorDescription ?? "").isEmpty, "errorDescription non-empty for \(err)")
        }

        print("PASS: all BlindTokenIos cross-platform vector and edge-case tests succeeded!")
    }
}
