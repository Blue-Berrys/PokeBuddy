package io.github.blueberrys.pokebuddy

import java.security.MessageDigest
import java.util.Base64

/** One approval a computer offers to this phone, once. */
class ApprovalRequest(
    val herd: String,
    /** Device ids. */
    val computer: String,
    val phone: String,
    val item: String,
    val request: String,
    /** The end of its time on the computer's clock, in ms. */
    val until: Long,
)

/**
 * The texts of AgentHerd's packages/devices/src/approvals.ts (its ADR 0138). Both sides must build the
 * same bytes; the tests use AgentHerd's examples.
 */
object ApprovalText {
    private val WORD = Regex("[A-Za-z0-9_-]+")

    fun base64url(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    private fun sha256(text: String) = MessageDigest.getInstance("SHA-256").digest(text.encodeToByteArray())

    /** What is signed to allow a request. `shown`: the text on the card, not one that Node names. */
    fun signed(r: ApprovalRequest, shown: String): String {
        val fields = listOf(r.herd, r.computer, r.phone, r.item, r.request, r.until.toString())
        require(fields.all(WORD::matches)) { "Bad approval request" }
        return listOf("agentherd-approval/1", fields.joinToString(" "), "allow", base64url(sha256(shown))).joinToString("\n")
    }

    /** What is sent before the random number itself may be seen. */
    fun commit(random: String): String = base64url(hash("commit", random))

    /** The digits the owner compares before the computer saves the key. */
    fun digits(herd: String, computer: String, phone: String, key: String, computerRandom: String, phoneRandom: String): String {
        val hash = hash("agentherd-approval-digits/1", herd, computer, phone, key, computerRandom, phoneRandom)
        val bits = hash.take(6).fold(0L) { sum, byte -> (sum shl 8) or (byte.toLong() and 0xff) }
        return (bits % 1_000_000).toString().padStart(6, '0')
    }

    /** SHA-256 of the parts as a JSON array. The parts need no escapes, so none are written. */
    private fun hash(label: String, vararg parts: String): ByteArray {
        require(parts.all(WORD::matches)) { "Bad part" }
        return sha256((listOf(label) + parts).joinToString(",", "[", "]") { "\"$it\"" })
    }
}
