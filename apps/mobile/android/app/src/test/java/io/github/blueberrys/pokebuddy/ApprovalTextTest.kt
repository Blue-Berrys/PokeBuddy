package io.github.blueberrys.pokebuddy

import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** The examples are a copy of AgentHerd's packages/devices/test/approval-examples.json. */
class ApprovalTextTest {
    private val example = JSONObject(javaClass.getResource("/approval-examples.json")!!.readText())
    private val request = example.getJSONObject("request")

    private fun request(item: String = request.getString("item")) = ApprovalRequest(
        request.getString("herd"), request.getString("computer"), request.getString("phone"),
        item, request.getString("request"), request.getLong("until"),
    )

    @Test
    fun signsTheSameTextAsTheComputerChecks() {
        val signed = ApprovalText.signed(request(), example.getString("text"))
        assertEquals(example.getString("signed"), signed)
        val decode = Base64.getUrlDecoder()
        val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(decode.decode(example.getString("key"))))
        val check = Signature.getInstance("SHA256withECDSA").apply { initVerify(key); update(signed.encodeToByteArray()) }
        assertTrue(check.verify(decode.decode(example.getString("signature"))))
    }

    @Test
    fun showsTheSameDigits() {
        val digits = example.getJSONObject("digits")
        val phoneRandom = digits.getString("phoneRandom")
        assertEquals(digits.getString("commit"), ApprovalText.commit(phoneRandom))
        assertEquals(
            digits.getString("shown"),
            ApprovalText.digits(
                request.getString("herd"), request.getString("computer"), request.getString("phone"),
                example.getString("key"), digits.getString("computerRandom"), phoneRandom,
            ),
        )
    }

    @Test
    fun refusesAnIdThatCouldBeReadAsTwo() {
        for (item in listOf("a b", "a\nb", "")) assertThrows(IllegalArgumentException::class.java) { ApprovalText.signed(request(item), "x") }
    }
}
