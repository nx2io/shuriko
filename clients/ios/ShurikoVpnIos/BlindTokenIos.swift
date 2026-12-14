import Foundation
#if canImport(CryptoKit)
import CryptoKit
#endif
#if canImport(Security)
import Security
#endif

// MARK: - RFC 9474 RSAPBSSA-SHA384-PSS-Randomized & RFC 7748 X25519 for iOS

#if canImport(CryptoKit)
public struct IosWgKeyPair: Sendable {
    public let privateKeyBase64: String
    public let publicKeyBase64: String

    public static func generate() -> IosWgKeyPair {
        let privateKey = Curve25519.KeyAgreement.PrivateKey()
        return IosWgKeyPair(
            privateKeyBase64: privateKey.rawRepresentation.base64EncodedString(),
            publicKeyBase64: privateKey.publicKey.rawRepresentation.base64EncodedString()
        )
    }

    public static func fromPrivateKeyBase64(_ privateKeyBase64: String) -> IosWgKeyPair? {
        guard
            let raw = Data(base64Encoded: privateKeyBase64),
            let privateKey = try? Curve25519.KeyAgreement.PrivateKey(rawRepresentation: raw)
        else {
            return nil
        }
        return IosWgKeyPair(
            privateKeyBase64: privateKey.rawRepresentation.base64EncodedString(),
            publicKeyBase64: privateKey.publicKey.rawRepresentation.base64EncodedString()
        )
    }
}
#endif

public enum BlindTokenIosError: Error, LocalizedError, Equatable {
    case invalidSpkiPem
    case invalidModulusLength
    case invalidMessageLength
    case invalidInput
    case invalidSignatureLength
    case randomGenerationFailed
    case verificationFailed

    public var errorDescription: String? {
        switch self {
        case .invalidSpkiPem:
            return "Invalid SubjectPublicKeyInfo PEM/DER encoding"
        case .invalidModulusLength:
            return "Expected 2048-bit RSA modulus"
        case .invalidMessageLength:
            return "Expected 32-byte blind token message"
        case .invalidInput:
            return "Invalid blind token input"
        case .invalidSignatureLength:
            return "Invalid blind signature length"
        case .randomGenerationFailed:
            return "Cryptographically secure random generation failed"
        case .verificationFailed:
            return "RSAPBSSA blind signature verification failed"
        }
    }
}

public struct PreparedIosBlindToken: Sendable {
    public let modulusBytes: [UInt8]
    public let exponentBytes: [UInt8]
    public let preparedMessage: Data
    public let infoBytes: Data
    public let rInvBytes: [UInt8]
    public let blindedMsgBase64: String

    /// Unblinds the server's blind signature and verifies the resulting RSAPBSSA-SHA384-PSS signature locally.
    public func finalize(blindSigBase64: String) throws -> String {
        guard let zData = Data(base64Encoded: blindSigBase64), zData.count == modulusBytes.count else {
            throw BlindTokenIosError.invalidSignatureLength
        }
        let zBytes = [UInt8](zData)
        guard BigUInt2048.compare(zBytes, modulusBytes) < 0 else {
            throw BlindTokenIosError.verificationFailed
        }
        let sBytes = BigUInt2048.modMul(zBytes, rInvBytes, modulus: modulusBytes)
        guard BlindTokenIos.verify(
            modulusBytes: modulusBytes,
            signatureBytes: sBytes,
            preparedMessage: preparedMessage,
            infoBytes: infoBytes
        ) else {
            throw BlindTokenIosError.verificationFailed
        }
        return Data(sBytes).base64EncodedString()
    }
}

public enum BlindTokenIos {
    /// Parses a PEM or Base64 DER RSA SubjectPublicKeyInfo and prepares an RFC 9474 RSAPBSSA-SHA384-PSS-Randomized blind token with metadata `info`.
    public static func prepare(publicKeyPem: String, infoBase64: String) throws -> PreparedIosBlindToken {
        guard let infoData = Data(base64Encoded: infoBase64) else {
            throw BlindTokenIosError.invalidSpkiPem
        }
        let modulusBytes = try modulusFromPem(publicKeyPem)
        let message = Data(try secureRandomBytes(count: 32))
        return try blind(
            modulusBytes: modulusBytes,
            message: message,
            infoBytes: infoData,
            nextRandom: secureRandomBytes(count:)
        )
    }

    /// Prepares `count` (1..6) independent blind tokens under a single Stage 1 `v: 2` grant.
    public static func prepareBatch(
        publicKeyPem: String,
        infoBase64: String,
        count: Int
    ) throws -> [PreparedIosBlindToken] {
        guard count >= 1 && count <= 6 else {
            throw BlindTokenIosError.invalidInput
        }
        guard let infoData = Data(base64Encoded: infoBase64) else {
            throw BlindTokenIosError.invalidSpkiPem
        }
        let modulusBytes = try modulusFromPem(publicKeyPem)
        var items: [PreparedIosBlindToken] = []
        items.reserveCapacity(count)
        for _ in 0..<count {
            let message = Data(try secureRandomBytes(count: 32))
            let prepared = try blind(
                modulusBytes: modulusBytes,
                message: message,
                infoBytes: infoData,
                nextRandom: secureRandomBytes(count:)
            )
            items.append(prepared)
        }
        return items
    }

    /// Parses an RSA SubjectPublicKeyInfo PEM/DER string and returns the 256-byte big-endian modulus.
    public static func modulusFromPem(_ publicKeyPem: String) throws -> [UInt8] {
        let stripped = publicKeyPem
            .replacingOccurrences(of: "-----BEGIN PUBLIC KEY-----", with: "")
            .replacingOccurrences(of: "-----END PUBLIC KEY-----", with: "")
            .components(separatedBy: .whitespacesAndNewlines)
            .joined()

        guard let derData = Data(base64Encoded: stripped) else {
            throw BlindTokenIosError.invalidSpkiPem
        }

        let (nBytes, _) = try parseRsaSpkiDer([UInt8](derData))
        guard nBytes.count == 256, (nBytes[0] & 0x80) != 0 else {
            throw BlindTokenIosError.invalidModulusLength
        }
        return nBytes
    }

    /// Deterministic/injectable client half of RSAPBSSA-SHA384-PSS-Randomized (matches `BlindToken.blind` in Kotlin).
    public static func blind(
        modulusBytes: [UInt8],
        message: Data,
        infoBytes: Data,
        nextRandom: (Int) throws -> [UInt8]
    ) throws -> PreparedIosBlindToken {
        guard modulusBytes.count == 256, (modulusBytes[0] & 0x80) != 0 else {
            throw BlindTokenIosError.invalidModulusLength
        }
        guard message.count == 32 else {
            throw BlindTokenIosError.invalidMessageLength
        }

        let prefix = try nextRandom(32)
        guard prefix.count == 32 else {
            throw BlindTokenIosError.invalidInput
        }
        var prepared = Data(capacity: 64)
        prepared.append(contentsOf: prefix)
        prepared.append(message)

        let salt = try nextRandom(48)
        guard salt.count == 48 else {
            throw BlindTokenIosError.invalidInput
        }

        let msgPrime = messagePrime(infoBytes: infoBytes, prepared: prepared)
        let encodedMsg = try emsaPssEncode(message: msgPrime, modulusBits: 2048, salt: salt)
        guard BigUInt2048.isCoprime(encodedMsg, modulus: modulusBytes) else {
            throw BlindTokenIosError.invalidInput
        }

        let width = modulusBytes.count
        var rBytes: [UInt8] = []
        var rInv: [UInt8] = []
        while true {
            let candidate = try nextRandom(width)
            guard candidate.count == width else {
                throw BlindTokenIosError.invalidInput
            }
            if BigUInt2048.isZero(candidate) || BigUInt2048.compare(candidate, modulusBytes) >= 0 {
                continue
            }
            guard BigUInt2048.isCoprime(candidate, modulus: modulusBytes) else {
                continue
            }
            if let inv = BigUInt2048.modInverse(candidate, modulus: modulusBytes) {
                rBytes = candidate
                rInv = inv
                break
            }
        }

        let derivedExponent = deriveExponent(modulusBytes: modulusBytes, infoBytes: infoBytes)
        let rE = BigUInt2048.modExp(rBytes, exponent: derivedExponent, modulus: modulusBytes)
        let blinded = BigUInt2048.modMul(encodedMsg, rE, modulus: modulusBytes)

        return PreparedIosBlindToken(
            modulusBytes: modulusBytes,
            exponentBytes: derivedExponent,
            preparedMessage: prepared,
            infoBytes: infoBytes,
            rInvBytes: rInv,
            blindedMsgBase64: Data(blinded).base64EncodedString()
        )
    }

    /// Verifies an unblinded RSAPBSSA-SHA384-PSS signature under the partially-blind derived exponent.
    public static func verify(
        modulusBytes: [UInt8],
        signatureBytes: [UInt8],
        preparedMessage: Data,
        infoBytes: Data
    ) -> Bool {
        guard modulusBytes.count == 256, (modulusBytes[0] & 0x80) != 0 else {
            return false
        }
        guard signatureBytes.count == 256, BigUInt2048.compare(signatureBytes, modulusBytes) < 0 else {
            return false
        }
        let derivedExponent = deriveExponent(modulusBytes: modulusBytes, infoBytes: infoBytes)
        let encoded = BigUInt2048.modExp(signatureBytes, exponent: derivedExponent, modulus: modulusBytes)
        let msgPrime = messagePrime(infoBytes: infoBytes, prepared: preparedMessage)
        return emsaPssVerify(message: msgPrime, em: encoded, modulusBits: 2048)
    }

    /// `msgPrime = "msg" || I2OSP(len(info), 4) || info || prepared`
    public static func messagePrime(infoBytes: Data, prepared: Data) -> Data {
        var out = Data("msg".utf8)
        var infoLenBe = UInt32(infoBytes.count).bigEndian
        withUnsafeBytes(of: &infoLenBe) { out.append(contentsOf: $0) }
        out.append(infoBytes)
        out.append(prepared)
        return out
    }

    /// Partially-blind public exponent from draft-amjad-cfrg-partially-blind-rsa (matches `deriveExponent` in Kotlin and TS).
    public static func deriveExponent(modulusBytes: [UInt8], infoBytes: Data) -> [UInt8] {
        let modulusBits = modulusBytes.count * 8
        let lambdaLen = modulusBits >> 4 // 128 bytes for 2048-bit modulus
        var input = Data("key".utf8)
        input.append(infoBytes)
        input.append(0x00)

        var expanded = hkdfSha384(
            input: [UInt8](input),
            salt: modulusBytes,
            info: [UInt8]("PBRSA".utf8),
            length: lambdaLen + 16
        )
        expanded[0] &= 0x3F
        expanded[lambdaLen - 1] |= 0x01
        return Array(expanded[0..<lambdaLen])
    }

    /// RFC 5869 HKDF-SHA384 (Extract + Expand), matching `hkdfSha384` in Kotlin.
    public static func hkdfSha384(
        input: [UInt8],
        salt: [UInt8],
        info: [UInt8],
        length: Int
    ) -> [UInt8] {
        let prk = hmacSha384(key: salt, data: input)
        let hashLen = prk.count
        var out = [UInt8]()
        out.reserveCapacity(length)
        var previous: [UInt8] = []
        var counter: UInt8 = 1
        while out.count < length {
            var block = [UInt8]()
            block.reserveCapacity(previous.count + info.count + 1)
            block.append(contentsOf: previous)
            block.append(contentsOf: info)
            block.append(counter)
            previous = hmacSha384(key: prk, data: block)
            let take = min(hashLen, length - out.count)
            out.append(contentsOf: previous[0..<take])
            counter &+= 1
        }
        return out
    }

    public static func mgf1Sha384(seed: Data, length: Int) -> [UInt8] {
        var out = [UInt8]()
        out.reserveCapacity(length)
        var counter: UInt32 = 0
        let seedBytes = [UInt8](seed)
        while out.count < length {
            var block = seedBytes
            block.append(UInt8((counter >> 24) & 0xFF))
            block.append(UInt8((counter >> 16) & 0xFF))
            block.append(UInt8((counter >> 8) & 0xFF))
            block.append(UInt8(counter & 0xFF))
            let digest = sha384(block)
            let take = min(digest.count, length - out.count)
            out.append(contentsOf: digest[0..<take])
            counter += 1
        }
        return out
    }

    public static func emsaPssEncode(message: Data, modulusBits: Int, salt: [UInt8]? = nil) throws -> [UInt8] {
        let emBits = modulusBits - 1
        let emLen = (emBits + 7) / 8
        let hLen = 48
        let sLen = 48
        let actualSalt = try salt ?? secureRandomBytes(count: sLen)
        guard actualSalt.count == sLen, emLen >= hLen + sLen + 2 else {
            throw BlindTokenIosError.invalidInput
        }
        let mHash = sha384([UInt8](message))

        var mPrime = [UInt8](repeating: 0, count: 8)
        mPrime.append(contentsOf: mHash)
        mPrime.append(contentsOf: actualSalt)
        let h = sha384(mPrime)

        let psLen = emLen - sLen - hLen - 2
        var db = [UInt8](repeating: 0, count: psLen)
        db.append(0x01)
        db.append(contentsOf: actualSalt)

        let dbMask = mgf1Sha384(seed: Data(h), length: emLen - hLen - 1)
        var maskedDb = zip(db, dbMask).map { $0 ^ $1 }
        let topBitsToClear = 8 * emLen - emBits
        if topBitsToClear > 0 {
            maskedDb[0] &= UInt8(0xFF >> topBitsToClear)
        }

        var em = maskedDb
        em.append(contentsOf: h)
        em.append(0xBC)
        return em
    }

    public static func emsaPssVerify(message: Data, em: [UInt8], modulusBits: Int) -> Bool {
        let emBits = modulusBits - 1
        let emLen = (emBits + 7) / 8
        let hLen = 48
        let sLen = 48
        guard emLen >= hLen + sLen + 2, em.count == emLen else {
            return false
        }
        guard em[emLen - 1] == 0xBC else {
            return false
        }
        let maskedLen = emLen - hLen - 1
        let maskedDb = Array(em[0..<maskedLen])
        let hash = Array(em[maskedLen..<(maskedLen + hLen)])
        let unusedBits = 8 * emLen - emBits
        if unusedBits > 0 {
            let mask = UInt8(truncatingIfNeeded: 0xFF << (8 - unusedBits))
            if (maskedDb[0] & mask) != 0 {
                return false
            }
        }
        let dbMask = mgf1Sha384(seed: Data(hash), length: maskedLen)
        var db = zip(maskedDb, dbMask).map { $0 ^ $1 }
        if unusedBits > 0 {
            db[0] &= UInt8(0xFF >> unusedBits)
        }
        let padLen = emLen - hLen - sLen - 2
        for i in 0..<padLen {
            if db[i] != 0x00 {
                return false
            }
        }
        guard db[padLen] == 0x01 else {
            return false
        }
        let salt = Array(db[(maskedLen - sLen)..<maskedLen])
        let mHash = sha384([UInt8](message))
        var mPrime = [UInt8](repeating: 0, count: 8)
        mPrime.append(contentsOf: mHash)
        mPrime.append(contentsOf: salt)
        let expected = sha384(mPrime)
        return constantTimeEquals(expected, hash)
    }

    private static func constantTimeEquals(_ a: [UInt8], _ b: [UInt8]) -> Bool {
        guard a.count == b.count else { return false }
        var diff: UInt8 = 0
        for i in 0..<a.count {
            diff |= a[i] ^ b[i]
        }
        return diff == 0
    }

    private static func secureRandomBytes(count: Int) throws -> [UInt8] {
        var bytes = [UInt8](repeating: 0, count: count)
        #if canImport(Security)
        let status = bytes.withUnsafeMutableBufferPointer { buf in
            SecRandomCopyBytes(kSecRandomDefault, count, buf.baseAddress!)
        }
        guard status == errSecSuccess else {
            throw BlindTokenIosError.randomGenerationFailed
        }
        #else
        guard let handle = FileHandle(forReadingAtPath: "/dev/urandom"),
              let data = try? handle.read(upToCount: count),
              data.count == count else {
            throw BlindTokenIosError.randomGenerationFailed
        }
        bytes = [UInt8](data)
        #endif
        return bytes
    }

    private static func sha384(_ data: [UInt8]) -> [UInt8] {
        #if canImport(CryptoKit)
        return [UInt8](SHA384.hash(data: data))
        #else
        return PureSha384.hash(data)
        #endif
    }

    private static func hmacSha384(key: [UInt8], data: [UInt8]) -> [UInt8] {
        #if canImport(CryptoKit)
        let symKey = SymmetricKey(data: key)
        let mac = HMAC<SHA384>.authenticationCode(for: data, using: symKey)
        return [UInt8](mac)
        #else
        let blockSize = 128
        var k = key.count > blockSize ? PureSha384.hash(key) : key
        if k.count < blockSize {
            k.append(contentsOf: [UInt8](repeating: 0, count: blockSize - k.count))
        }
        let oKeyPad = k.map { $0 ^ 0x5C }
        let iKeyPad = k.map { $0 ^ 0x36 }
        var inner = iKeyPad
        inner.append(contentsOf: data)
        let innerHash = PureSha384.hash(inner)
        var outer = oKeyPad
        outer.append(contentsOf: innerHash)
        return PureSha384.hash(outer)
        #endif
    }

    private static func parseRsaSpkiDer(_ der: [UInt8]) throws -> ([UInt8], [UInt8]) {
        var idx = 0
        func readTag(_ expected: UInt8) throws {
            guard idx < der.count, der[idx] == expected else {
                throw BlindTokenIosError.invalidSpkiPem
            }
            idx += 1
        }
        func readLength() throws -> Int {
            guard idx < der.count else { throw BlindTokenIosError.invalidSpkiPem }
            let first = Int(der[idx])
            idx += 1
            if (first & 0x80) == 0 { return first }
            let count = first & 0x7F
            guard count > 0, count <= 4, idx + count <= der.count else {
                throw BlindTokenIosError.invalidSpkiPem
            }
            var len = 0
            for _ in 0..<count {
                len = (len << 8) | Int(der[idx])
                idx += 1
            }
            return len
        }
        try readTag(0x30)
        _ = try readLength()
        try readTag(0x30)
        let algLen = try readLength()
        guard idx + algLen <= der.count else { throw BlindTokenIosError.invalidSpkiPem }
        idx += algLen
        try readTag(0x03)
        _ = try readLength()
        guard idx < der.count, der[idx] == 0x00 else { throw BlindTokenIosError.invalidSpkiPem }
        idx += 1
        try readTag(0x30)
        _ = try readLength()
        try readTag(0x02)
        let nLen = try readLength()
        guard idx + nLen <= der.count else { throw BlindTokenIosError.invalidSpkiPem }
        var nBytes = Array(der[idx..<(idx + nLen)])
        idx += nLen
        while nBytes.count > 256 && nBytes.first == 0x00 {
            nBytes.removeFirst()
        }
        try readTag(0x02)
        let eLen = try readLength()
        guard idx + eLen <= der.count else { throw BlindTokenIosError.invalidSpkiPem }
        let eBytes = Array(der[idx..<(idx + eLen)])
        return (nBytes, eBytes)
    }
}

// MARK: - Arbitrary-precision unsigned big integer arithmetic for 2048-bit RSA

public enum BigUInt2048 {
    /// Little-endian 64-bit limbs with no trailing zero limbs.
    struct Limbs: Equatable {
        var words: [UInt64]

        static let zero = Limbs(words: [])
        static let one = Limbs(words: [1])

        init(words: [UInt64]) {
            var trimmed = words
            while trimmed.last == 0 {
                trimmed.removeLast()
            }
            self.words = trimmed
        }

        init(bigEndianBytes bytes: [UInt8]) {
            var start = 0
            while start < bytes.count && bytes[start] == 0 {
                start += 1
            }
            let count = bytes.count - start
            if count == 0 {
                self.init(words: [])
                return
            }
            let limbCount = (count + 7) / 8
            var out = [UInt64](repeating: 0, count: limbCount)
            var byteIdx = bytes.count - 1
            for limbIdx in 0..<limbCount {
                var w: UInt64 = 0
                for shift in stride(from: 0, to: 64, by: 8) {
                    if byteIdx < start { break }
                    w |= UInt64(bytes[byteIdx]) << shift
                    byteIdx -= 1
                }
                out[limbIdx] = w
            }
            self.init(words: out)
        }

        var isZero: Bool { words.isEmpty }
        var isOne: Bool { words.count == 1 && words[0] == 1 }

        var bitLength: Int {
            guard let top = words.last else { return 0 }
            return (words.count - 1) * 64 + (64 - top.leadingZeroBitCount)
        }

        func bit(at index: Int) -> Bool {
            let wordIdx = index >> 6
            guard wordIdx < words.count else { return false }
            return ((words[wordIdx] >> (index & 63)) & 1) == 1
        }

        func toBigEndianBytes(length: Int) -> [UInt8] {
            var out = [UInt8](repeating: 0, count: length)
            for limbIdx in 0..<words.count {
                let w = words[limbIdx]
                for b in 0..<8 {
                    let posFromRight = limbIdx * 8 + b
                    if posFromRight < length {
                        out[length - 1 - posFromRight] = UInt8((w >> (b * 8)) & 0xFF)
                    }
                }
            }
            return out
        }

        static func compare(_ a: Limbs, _ b: Limbs) -> Int {
            if a.words.count != b.words.count {
                return a.words.count < b.words.count ? -1 : 1
            }
            for i in stride(from: a.words.count - 1, through: 0, by: -1) {
                if a.words[i] != b.words[i] {
                    return a.words[i] < b.words[i] ? -1 : 1
                }
            }
            return 0
        }

        static func add(_ a: Limbs, _ b: Limbs) -> Limbs {
            let n = max(a.words.count, b.words.count)
            var out = [UInt64](repeating: 0, count: n + 1)
            var carry: UInt64 = 0
            for i in 0..<n {
                let av = i < a.words.count ? a.words[i] : 0
                let bv = i < b.words.count ? b.words[i] : 0
                let (s1, c1) = av.addingReportingOverflow(bv)
                let (s2, c2) = s1.addingReportingOverflow(carry)
                out[i] = s2
                carry = (c1 ? 1 : 0) + (c2 ? 1 : 0)
            }
            out[n] = carry
            return Limbs(words: out)
        }

        /// Requires a >= b.
        static func sub(_ a: Limbs, _ b: Limbs) -> Limbs {
            var out = a.words
            var borrow: UInt64 = 0
            for i in 0..<out.count {
                let bv = i < b.words.count ? b.words[i] : 0
                let (d1, c1) = out[i].subtractingReportingOverflow(bv)
                let (d2, c2) = d1.subtractingReportingOverflow(borrow)
                out[i] = d2
                borrow = (c1 ? 1 : 0) + (c2 ? 1 : 0)
            }
            return Limbs(words: out)
        }

        static func mul(_ a: Limbs, _ b: Limbs) -> Limbs {
            if a.isZero || b.isZero { return .zero }
            var out = [UInt64](repeating: 0, count: a.words.count + b.words.count)
            for i in 0..<a.words.count {
                let ai = a.words[i]
                var carry: UInt64 = 0
                for j in 0..<b.words.count {
                    let (hi, lo) = ai.multipliedFullWidth(by: b.words[j])
                    let (s1, c1) = out[i + j].addingReportingOverflow(lo)
                    let (s2, c2) = s1.addingReportingOverflow(carry)
                    out[i + j] = s2
                    carry = hi &+ (c1 ? 1 : 0) &+ (c2 ? 1 : 0)
                }
                var k = i + b.words.count
                while carry != 0 {
                    let (s, c) = out[k].addingReportingOverflow(carry)
                    out[k] = s
                    carry = c ? 1 : 0
                    k += 1
                }
            }
            return Limbs(words: out)
        }

        static func shiftLeft(_ a: Limbs, by bits: Int) -> Limbs {
            if a.isZero || bits == 0 { return a }
            let wordShift = bits >> 6
            let bitShift = bits & 63
            var out = [UInt64](repeating: 0, count: a.words.count + wordShift + 1)
            if bitShift == 0 {
                for i in 0..<a.words.count {
                    out[i + wordShift] = a.words[i]
                }
            } else {
                var carry: UInt64 = 0
                for i in 0..<a.words.count {
                    let w = a.words[i]
                    out[i + wordShift] = (w << bitShift) | carry
                    carry = w >> (64 - bitShift)
                }
                out[a.words.count + wordShift] = carry
            }
            return Limbs(words: out)
        }

        static func divMod(_ dividend: Limbs, _ divisor: Limbs) -> (quotient: Limbs, remainder: Limbs) {
            precondition(!divisor.isZero, "Division by zero")
            let cmp = compare(dividend, divisor)
            if cmp < 0 { return (.zero, dividend) }
            if cmp == 0 { return (.one, .zero) }

            var remainder = dividend
            let dBits = divisor.bitLength
            let maxShift = dividend.bitLength - dBits
            var qWords = [UInt64](repeating: 0, count: (maxShift >> 6) + 1)

            while compare(remainder, divisor) >= 0 {
                var shift = remainder.bitLength - dBits
                var shifted = shiftLeft(divisor, by: shift)
                if compare(shifted, remainder) > 0 {
                    shift -= 1
                    shifted = shiftLeft(divisor, by: shift)
                }
                remainder = sub(remainder, shifted)
                qWords[shift >> 6] |= (1 as UInt64) << (shift & 63)
            }
            return (Limbs(words: qWords), remainder)
        }

        static func modSub(_ a: Limbs, _ b: Limbs, modulus: Limbs) -> Limbs {
            if compare(a, b) >= 0 {
                return sub(a, b)
            } else {
                return sub(modulus, sub(b, a))
            }
        }

        static func modMul(_ a: Limbs, _ b: Limbs, modulus: Limbs) -> Limbs {
            return divMod(mul(a, b), modulus).remainder
        }

        static func modExp(_ base: Limbs, exponent: Limbs, modulus: Limbs) -> Limbs {
            if modulus.isOne { return .zero }
            var result = Limbs.one
            var b = divMod(base, modulus).remainder
            let bits = exponent.bitLength
            for i in 0..<bits {
                if exponent.bit(at: i) {
                    result = modMul(result, b, modulus: modulus)
                }
                if i + 1 < bits {
                    b = modMul(b, b, modulus: modulus)
                }
            }
            return result
        }

        static func gcd(_ a: Limbs, _ b: Limbs) -> Limbs {
            var x = a
            var y = b
            while !y.isZero {
                let rem = divMod(x, y).remainder
                x = y
                y = rem
            }
            return x
        }

        /// Extended Euclidean algorithm returning `a^-1 mod modulus`, or `nil` if `gcd(a, modulus) != 1`.
        static func modInverse(_ a: Limbs, modulus: Limbs) -> Limbs? {
            if modulus.isZero || modulus.isOne { return nil }
            var r = modulus
            var newR = divMod(a, modulus).remainder
            if newR.isZero { return nil }
            var t = Limbs.zero
            var newT = Limbs.one

            while !newR.isZero {
                let (q, rem) = divMod(r, newR)
                r = newR
                newR = rem
                let qNewT = divMod(mul(q, newT), modulus).remainder
                let nextT = modSub(t, qNewT, modulus: modulus)
                t = newT
                newT = nextT
            }
            guard r.isOne else { return nil }
            return t
        }
    }

    public static func isZero(_ a: [UInt8]) -> Bool {
        return Limbs(bigEndianBytes: a).isZero
    }

    public static func compare(_ a: [UInt8], _ b: [UInt8]) -> Int {
        return Limbs.compare(Limbs(bigEndianBytes: a), Limbs(bigEndianBytes: b))
    }

    public static func gcd(_ a: [UInt8], _ b: [UInt8]) -> [UInt8] {
        let g = Limbs.gcd(Limbs(bigEndianBytes: a), Limbs(bigEndianBytes: b))
        return g.toBigEndianBytes(length: max(a.count, b.count))
    }

    public static func isCoprime(_ a: [UInt8], modulus: [UInt8]) -> Bool {
        return Limbs.gcd(Limbs(bigEndianBytes: a), Limbs(bigEndianBytes: modulus)).isOne
    }

    public static func modExp(_ base: [UInt8], exponent: [UInt8], modulus: [UInt8]) -> [UInt8] {
        let res = Limbs.modExp(
            Limbs(bigEndianBytes: base),
            exponent: Limbs(bigEndianBytes: exponent),
            modulus: Limbs(bigEndianBytes: modulus)
        )
        return res.toBigEndianBytes(length: modulus.count)
    }

    public static func modMul(_ a: [UInt8], _ b: [UInt8], modulus: [UInt8]) -> [UInt8] {
        let res = Limbs.modMul(
            Limbs(bigEndianBytes: a),
            Limbs(bigEndianBytes: b),
            modulus: Limbs(bigEndianBytes: modulus)
        )
        return res.toBigEndianBytes(length: modulus.count)
    }

    public static func modAdd(_ a: [UInt8], _ b: [UInt8], modulus: [UInt8]) -> [UInt8] {
        let m = Limbs(bigEndianBytes: modulus)
        let sum = Limbs.add(Limbs(bigEndianBytes: a), Limbs(bigEndianBytes: b))
        let res = Limbs.divMod(sum, m).remainder
        return res.toBigEndianBytes(length: modulus.count)
    }

    public static func modInverse(_ a: [UInt8], modulus: [UInt8]) -> [UInt8]? {
        guard let inv = Limbs.modInverse(
            Limbs(bigEndianBytes: a),
            modulus: Limbs(bigEndianBytes: modulus)
        ) else {
            return nil
        }
        return inv.toBigEndianBytes(length: modulus.count)
    }
}

#if !canImport(CryptoKit)
// Pure-Swift FIPS 180-4 SHA-384 used only on non-Apple platforms (e.g. Linux CLI test verification).
private enum PureSha384 {
    private static let k: [UInt64] = [
        0x428a2f98d728ae22, 0x7137449123ef65cd, 0xb5c0fbcfec4d3b2f, 0xe9b5dba58189dbbc,
        0x3956c25bf348b538, 0x59f111f1b605d019, 0x923f82a4af194f9b, 0xab1c5ed5da6d8118,
        0xd807aa98a3030242, 0x12835b0145706fbe, 0x243185be4ee4b28c, 0x550c7dc3d5ffb4e2,
        0x72be5d74f27b896f, 0x80deb1fe3b1696b1, 0x9bdc06a725c71235, 0xc19bf174cf692694,
        0xe49b69c19ef14ad2, 0xefbe4786384f25e3, 0x0fc19dc68b8cd5b5, 0x240ca1cc77ac9c65,
        0x2de92c6f592b0275, 0x4a7484aa6ea6e483, 0x5cb0a9dcbd41fbd4, 0x76f988da831153b5,
        0x983e5152ee66dfab, 0xa831c66d2db43210, 0xb00327c898fb213f, 0xbf597fc7beef0ee4,
        0xc6e00bf33da88fc2, 0xd5a79147930aa725, 0x06ca6351e003826f, 0x142929670a0e6e70,
        0x27b70a8546d22ffc, 0x2e1b21385c26c926, 0x4d2c6dfc5ac42aed, 0x53380d139d95b3df,
        0x650a73548baf63de, 0x766a0abb3c77b2a8, 0x81c2c92e47edaee6, 0x92722c851482353b,
        0xa2bfe8a14cf10364, 0xa81a664bbc423001, 0xc24b8b70d0f89791, 0xc76c51a30654be30,
        0xd192e819d6ef5218, 0xd69906245565a910, 0xf40e35855771202a, 0x106aa07032bbd1b8,
        0x19a4c116b8d2d0c8, 0x1e376c085141ab53, 0x2748774cdf8eeb99, 0x34b0bcb5e19b48a8,
        0x391c0cb3c5c95a63, 0x4ed8aa4ae3418acb, 0x5b9cca4f7763e373, 0x682e6ff3d6b2b8a3,
        0x748f82ee5defb2fc, 0x78a5636f43172f60, 0x84c87814a1f0ab72, 0x8cc702081a6439ec,
        0x90befffa23631e28, 0xa4506cebde82bde9, 0xbef9a3f7b2c67915, 0xc67178f2e372532b,
        0xca273eceea26619c, 0xd186b8c721c0c207, 0xeada7dd6cde0eb1e, 0xf57d4f7fee6ed178,
        0x06f067aa72176fba, 0x0a637dc5a2c898a6, 0x113f9804bef90dae, 0x1b710b35131c471b,
        0x28db77f523047d84, 0x32caab7b40c72493, 0x3c9ebe0a15c9bebc, 0x431d67c49c100d4c,
        0x4cc5d4becb3e42b6, 0x597f299cfc657e2a, 0x5fcb6fab3ad6faec, 0x6c44198c4a475817,
    ]

    static func hash(_ message: [UInt8]) -> [UInt8] {
        var h: [UInt64] = [
            0xcbbb9d5dc1059ed8, 0x629a292a367cd507,
            0x9159015a3070dd17, 0x152fecd8f70e5939,
            0x67332667ffc00b31, 0x8eb44a8768581511,
            0xdb0c2e0d64f98fa7, 0x47b5481dbefa4fa4,
        ]
        var padded = message
        let bitLen = UInt64(message.count) &* 8
        padded.append(0x80)
        while padded.count % 128 != 112 {
            padded.append(0x00)
        }
        for _ in 0..<8 { padded.append(0x00) } // high 64 bits of 128-bit length
        for shift in stride(from: 56, through: 0, by: -8) {
            padded.append(UInt8((bitLen >> shift) & 0xFF))
        }

        var w = [UInt64](repeating: 0, count: 80)
        func rotr(_ x: UInt64, _ n: UInt64) -> UInt64 { (x >> n) | (x << (64 - n)) }

        for chunkStart in stride(from: 0, to: padded.count, by: 128) {
            for i in 0..<16 {
                let off = chunkStart + i * 8
                w[i] = (UInt64(padded[off]) << 56) | (UInt64(padded[off + 1]) << 48)
                    | (UInt64(padded[off + 2]) << 40) | (UInt64(padded[off + 3]) << 32)
                    | (UInt64(padded[off + 4]) << 24) | (UInt64(padded[off + 5]) << 16)
                    | (UInt64(padded[off + 6]) << 8) | UInt64(padded[off + 7])
            }
            for i in 16..<80 {
                let s0 = rotr(w[i - 15], 1) ^ rotr(w[i - 15], 8) ^ (w[i - 15] >> 7)
                let s1 = rotr(w[i - 2], 19) ^ rotr(w[i - 2], 61) ^ (w[i - 2] >> 6)
                w[i] = w[i - 16] &+ s0 &+ w[i - 7] &+ s1
            }
            var a = h[0], b = h[1], c = h[2], d = h[3]
            var e = h[4], f = h[5], g = h[6], hh = h[7]
            for i in 0..<80 {
                let S1 = rotr(e, 14) ^ rotr(e, 18) ^ rotr(e, 41)
                let ch = (e & f) ^ ((~e) & g)
                let temp1 = hh &+ S1 &+ ch &+ k[i] &+ w[i]
                let S0 = rotr(a, 28) ^ rotr(a, 34) ^ rotr(a, 39)
                let maj = (a & b) ^ (a & c) ^ (b & c)
                let temp2 = S0 &+ maj
                hh = g; g = f; f = e; e = d &+ temp1
                d = c; c = b; b = a; a = temp1 &+ temp2
            }
            h[0] &+= a; h[1] &+= b; h[2] &+= c; h[3] &+= d
            h[4] &+= e; h[5] &+= f; h[6] &+= g; h[7] &+= hh
        }

        var out = [UInt8]()
        out.reserveCapacity(48)
        for i in 0..<6 {
            for shift in stride(from: 56, through: 0, by: -8) {
                out.append(UInt8((h[i] >> shift) & 0xFF))
            }
        }
        return out
    }
}
#endif
