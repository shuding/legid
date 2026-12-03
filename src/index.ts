// Default salt prefix for ID generation
const SALT = 'legid:'

// Default length for generated IDs if not specified
export const DEFAULT_ID_LENGTH = 16

// Minimum supported ID length
export const MIN_ID_LENGTH = 3

// Custom alphabet for ID generation
const ALPHABET =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

// Calculate the conversion ratio from hex to base62
const HEX_TO_ALPHABET_RATIO = Math.log(ALPHABET.length) / Math.log(16)

// SHA-1 is 160 bits, which is 40 hex characters. So the max length of the hex
// ID is 80 characters (40 from token, 40 from hash).
// 80 / 1.48855 = 53.74, so 54 is the largest approximate ID length.
export const MAX_ID_LENGTH = 54

export interface CreateIdOptions {
  /**
   * Approximate length of the generated ID. Defaults to `DEFAULT_ID_LENGTH`.
   */
  approximateLength?: number
  /**
   * Salt prefix used when hashing. Defaults to `'legid:'`.
   */
  salt?: string
  /**
   * Number of hex characters between hash characters. Defaults to `2`.
   */
  step?: number
}

export interface VerifyIdOptions {
  /**
   * Expected approximate length used to create the ID. Defaults to
   * `DEFAULT_ID_LENGTH`.
   */
  approximateLength?: number
  /**
   * Salt prefix used to create the ID. Defaults to `'legid:'`.
   */
  salt?: string
  /**
   * Step used to create the ID. Defaults to `2`.
   */
  step?: number
}

function assertOptionsObject(options: unknown): asserts options is object {
  if (
    options === null ||
    typeof options !== 'object' ||
    Array.isArray(options)
  ) {
    throw new Error('Options must be an object')
  }
}

function validateApproximateLength(approximateLength: number): void {
  if (
    !Number.isInteger(approximateLength) ||
    approximateLength < MIN_ID_LENGTH
  ) {
    throw new Error(`ID length must be an integer of at least ${MIN_ID_LENGTH}`)
  }

  if (approximateLength > MAX_ID_LENGTH) {
    throw new Error(`ID length exceeds maximum of ${MAX_ID_LENGTH} characters`)
  }
}

function validateStep(step: number): void {
  if (!Number.isInteger(step) || step < 2) {
    throw new Error('Step must be an integer of at least 2')
  }
}

function validateSalt(salt: string): void {
  if (typeof salt !== 'string') {
    throw new Error('Salt must be a string')
  }
}

function getCrypto(): Crypto {
  if (typeof globalThis.crypto === 'undefined') {
    throw new Error('legid requires the Web Crypto API (globalThis.crypto)')
  }

  return globalThis.crypto
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = getCrypto().subtle

  if (!subtle) {
    throw new Error(
      'legid requires SubtleCrypto (use a secure context in browsers)'
    )
  }

  return subtle
}

/**
 * Calculate required hex length for desired alphabet length.
 */
function calculateHexLength(alphabetLength: number): number {
  return Math.floor(alphabetLength * HEX_TO_ALPHABET_RATIO)
}

/**
 * Converts hex string to custom alphabet using base conversion.
 */
function hexToCustomAlphabet(hex: string): string {
  if (!hex) return ''

  let decimal = BigInt('0x' + hex)
  let result = ''

  const base = BigInt(ALPHABET.length)

  do {
    const remainder = decimal % base
    result = ALPHABET.charAt(Number(remainder)) + result
    decimal = decimal / base
  } while (decimal > 0n)

  return result
}

/**
 * Converts custom alphabet string back to hex using base conversion.
 */
function customAlphabetToHex(customStr: string): string {
  if (!customStr) return ''

  let decimal = 0n
  const base = BigInt(ALPHABET.length)

  for (let i = 0; i < customStr.length; i++) {
    const char = customStr.charAt(i)
    const index = ALPHABET.indexOf(char)

    if (index === -1) {
      throw new Error(`Invalid character: ${char}`)
    }

    decimal = decimal * base + BigInt(index)
  }

  return decimal.toString(16)
}

/**
 * Generates a random hex token of specified length using crypto.getRandomValues.
 */
function generateRandomHexToken(length: number): string {
  if (length <= 0) return ''

  const crypto = getCrypto()
  const array = new Uint8Array(Math.ceil(length / 2))
  crypto.getRandomValues(array)

  // Ensure that the first byte is not zero to avoid leading zeros in hex.
  while (array[0]! < 16) {
    crypto.getRandomValues(array)
  }

  const hex = Array.from(array, (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')

  return hex.substring(0, length)
}

/**
 * Converts ArrayBuffer to hex string.
 */
function arrayBufferToHex(buffer: ArrayBuffer): string {
  const byteArray = new Uint8Array(buffer)

  return Array.from(byteArray, (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

/**
 * Computes SHA-1 hash using SubtleCrypto.
 */
async function sha1(text: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(text)
  const hashBuffer = await getSubtleCrypto().digest('SHA-1', data)

  return arrayBufferToHex(hashBuffer)
}

/**
 * Creates a random ID.
 *
 * ID structure: chars at odd positions are from the random token, chars at
 * even positions are from the hash. Uses hex internally, converts to the
 * custom alphabet at the end.
 *
 * @throws {Error} If the options are invalid or Web Crypto is unavailable.
 */
export async function createId(options: CreateIdOptions = {}): Promise<string> {
  assertOptionsObject(options)

  const {
    approximateLength = DEFAULT_ID_LENGTH,
    salt = SALT,
    step = 2,
  } = options

  validateApproximateLength(approximateLength)
  validateStep(step)
  validateSalt(salt)

  // Calculate required hex length for the desired alphabet ID length
  const hexLength = calculateHexLength(approximateLength)

  if (step > hexLength - 1) {
    throw new Error(
      `Step cannot be greater than the data length: ${hexLength - 1}`
    )
  }

  // Generate random token
  const hexToken = generateRandomHexToken(
    Math.ceil((hexLength * (step - 1)) / step)
  )

  // Calculate hash
  const hexHash = await sha1(salt + hexToken)

  // Create hex ID
  let hexId = ''

  let tokenIndex = 0
  let hashIndex = 0
  for (let i = 0; i < hexLength; i++) {
    if ((i + 1) % step === 0) {
      hexId += hexHash.charAt(hashIndex++)
    } else {
      hexId += hexToken.charAt(tokenIndex++)
    }
  }

  return hexToCustomAlphabet(hexId)
}

/**
 * Verifies if an ID was created from the {@link createId} process.
 *
 * The ID is decoded back to hex, checked for the expected length, checked for
 * canonical encoding (so leading-zero padding is rejected), and then its hash
 * portion is verified.
 *
 * IDs created with a custom `approximateLength` must be verified with the same
 * `approximateLength`. The default is `DEFAULT_ID_LENGTH`.
 *
 * @returns `true` when the ID is valid, otherwise `false`.
 * @throws {Error} If the options are invalid or Web Crypto is unavailable.
 */
export async function verifyId(
  id: string,
  options: VerifyIdOptions = {}
): Promise<boolean> {
  assertOptionsObject(options)

  const {
    approximateLength = DEFAULT_ID_LENGTH,
    salt = SALT,
    step = 2,
  } = options

  validateApproximateLength(approximateLength)
  validateStep(step)
  validateSalt(salt)

  // Fail fast if the runtime cannot verify IDs, instead of silently returning
  // `false` for every valid-looking ID.
  getSubtleCrypto()

  if (typeof id !== 'string' || id.length === 0 || id.length > MAX_ID_LENGTH) {
    return false
  }

  const expectedHexLength = calculateHexLength(approximateLength)

  if (step > expectedHexLength - 1) {
    throw new Error(
      `Step cannot be greater than the data length: ${expectedHexLength - 1}`
    )
  }

  let hexId: string
  try {
    hexId = customAlphabetToHex(id)
  } catch {
    return false
  }

  // Reject IDs that decode to the wrong length or are not canonical. For
  // example, leading "a" characters are base62 zero and are stripped during
  // decoding, so "aaaaaaaa...api" would otherwise verify as "api".
  if (hexId.length !== expectedHexLength || hexToCustomAlphabet(hexId) !== id) {
    return false
  }

  let extractedHexToken = ''
  let extractedHexHash = ''

  for (let i = 0; i < hexId.length; i++) {
    if ((i + 1) % step === 0) {
      extractedHexHash += hexId.charAt(i)
    } else {
      extractedHexToken += hexId.charAt(i)
    }
  }

  if (extractedHexHash.length === 0) {
    return false
  }

  const expectedHexValue = await sha1(salt + extractedHexToken)

  return expectedHexValue.startsWith(extractedHexHash)
}
