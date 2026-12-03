package ee.tenman.portfolio.service.radio

import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.verbs.expect
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.math.RoundingMode

class SongsTest {
  private val show = listOf(0.0 to 400.0)

  private fun talk(
    from: Double,
    to: Double,
  ) = heard(from, to, 0.98, 0.0)

  private fun song(
    from: Double,
    to: Double,
  ) = heard(from, to, 0.0, 0.9)

  private fun sentence(vararg words: TranscriptWord) =
    TranscriptLine(words.first().start, words.last().end, words.joinToString("") { it.word }, words.toList())

  @Test
  fun `should cut a song between two stretches of talk`() {
    expect(songs(talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0), show, emptyList())).toEqual(listOf(100.0 to 299.5))
  }

  @Test
  fun `should keep talk over a music bed`() {
    expect(songs(heard(0.0, 400.0, 0.62, 0.91), show, emptyList())).toEqual(emptyList())
  }

  @Test
  fun `should keep music where the classifier still hears some speech`() {
    expect(songs(heard(0.0, 400.0, 0.35, 0.8), show, emptyList())).toEqual(emptyList())
  }

  @Test
  fun `should keep music shorter than ten seconds`() {
    expect(songs(talk(0.0, 100.0) + song(100.0, 109.0) + talk(109.0, 400.0), show, emptyList())).toEqual(emptyList())
  }

  @Test
  fun `should cut a song through a spoken line of three seconds inside it`() {
    val frames = talk(0.0, 100.0) + song(100.0, 200.0) + talk(200.0, 203.0) + song(203.0, 300.0) + talk(300.0, 400.0)
    expect(songs(frames, show, emptyList())).toEqual(listOf(100.0 to 299.5))
  }

  @Test
  fun `should keep a spoken line of more than three seconds between two songs`() {
    val frames = talk(0.0, 100.0) + song(100.0, 200.0) + talk(200.0, 203.5) + song(203.5, 300.0) + talk(300.0, 400.0)
    expect(songs(frames, show, emptyList())).toEqual(listOf(100.0 to 199.5, 203.5 to 299.5))
  }

  @Test
  fun `should cut a song through a stretch where nobody talks`() {
    val frames = talk(0.0, 100.0) + song(100.0, 200.0) + heard(200.0, 210.0, 0.01, 0.2) + song(210.0, 300.0) + talk(300.0, 400.0)
    expect(songs(frames, show, emptyList())).toEqual(listOf(100.0 to 299.5))
  }

  @Test
  fun `should keep a quiet stretch longer than fifteen seconds between two songs`() {
    val frames = talk(0.0, 100.0) + song(100.0, 200.0) + heard(200.0, 216.0, 0.01, 0.2) + song(216.0, 300.0) + talk(300.0, 400.0)
    expect(songs(frames, show, emptyList())).toEqual(listOf(100.0 to 199.5, 216.0 to 299.5))
  }

  @Test
  fun `should end a song where its music last held for two seconds`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 301.0) + song(301.0, 302.5) + talk(302.5, 400.0)
    expect(songs(frames, show, emptyList())).toEqual(listOf(100.0 to 299.5))
  }

  @Test
  fun `should cut only the part of a song inside the show`() {
    val frames = talk(0.0, 600.0) + song(600.0, 700.0) + talk(700.0, 800.0)
    expect(songs(frames, listOf(0.0 to 665.0), emptyList())).toEqual(listOf(600.0 to 665.0))
  }

  @Test
  fun `should leave a sliver of a song shorter than three seconds in the show`() {
    val frames = talk(0.0, 640.0) + song(640.0, 770.0) + talk(770.0, 900.0)
    expect(songs(frames, listOf(767.5 to 900.0), emptyList())).toEqual(emptyList())
  }

  @Test
  fun `should start a cut after the word it would split`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0)
    expect(songs(frames, show, listOf(sentence(TranscriptWord(99.8, 100.4, " muusikat"))))).toEqual(listOf(100.4 to 299.5))
  }

  @Test
  fun `should end a cut before the word it would split`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0)
    expect(songs(frames, show, listOf(sentence(TranscriptWord(299.3, 299.9, " Tere"))))).toEqual(listOf(100.0 to 299.3))
  }

  @Test
  fun `should start a cut after the sentence it would split`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0)
    val said = sentence(TranscriptWord(98.6, 99.7, " Postimehest"), TranscriptWord(100.2, 100.8, " vaadata."))
    expect(songs(frames, show, listOf(said))).toEqual(listOf(100.8 to 299.5))
  }

  @Test
  fun `should end a cut before the sentence it would split`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0)
    val said = sentence(TranscriptWord(298.9, 299.3, " Tere"), TranscriptWord(299.8, 300.5, " hommikust,"))
    expect(songs(frames, show, listOf(said))).toEqual(listOf(100.0 to 298.9))
  }

  @Test
  fun `should start a cut after a word of a sentence running more than eight seconds into the song`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0)
    val said = sentence(TranscriptWord(99.5, 100.2, " Kuulame"), TranscriptWord(108.4, 109.0, " muusikat."))
    expect(songs(frames, show, listOf(said))).toEqual(listOf(100.2 to 299.5))
  }

  @Test
  fun `should end a cut before a word of a sentence starting more than eight seconds before the song ends`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0)
    val said = sentence(TranscriptWord(290.0, 290.5, " Tere"), TranscriptWord(299.3, 299.8, " hommikust."))
    expect(songs(frames, show, listOf(said))).toEqual(listOf(100.0 to 299.3))
  }

  @Test
  fun `should cut through a word the transcript stretched over the music`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0)
    expect(songs(frames, show, listOf(sentence(TranscriptWord(99.6, 124.2, " to"))))).toEqual(listOf(100.0 to 299.5))
  }

  @Test
  fun `should join frames whose times were rounded to milliseconds`() {
    val frames = (0..30).map { SoundFrame(BigDecimal(1010.4875 + it * 0.5).setScale(3, RoundingMode.HALF_EVEN).toDouble(), 0.0, 0.9) }
    expect(songs(frames, listOf(0.0 to 2000.0), emptyList())).toEqual(listOf(1010.487 to 1025.487))
  }

  @Test
  fun `should cut nothing without sound frames`() {
    expect(songs(emptyList(), show, emptyList())).toEqual(emptyList())
  }

  @Test
  fun `should cut a jingle a voice talks over between two sentences`() {
    val frames = talk(0.0, 100.0) + song(100.0, 102.0) + heard(102.0, 103.5, 0.42, 0.71) + song(103.5, 106.5) + talk(106.5, 400.0)
    val words = listOf(TranscriptWord(99.2, 99.9, " noh"), TranscriptWord(106.6, 106.9, " Nii"))
    expect(songs(frames, show, words.map { sentence(it) })).toEqual(listOf(100.0 to 106.0))
  }

  @Test
  fun `should keep talk the transcript has no words for`() {
    val words = listOf(TranscriptWord(99.2, 99.9, " ja"), TranscriptWord(112.0, 112.4, " öö"))
    expect(songs(talk(0.0, 400.0), show, words.map { sentence(it) })).toEqual(emptyList())
  }

  @Test
  fun `should keep a jingle shorter than three seconds`() {
    val frames = talk(0.0, 100.0) + song(100.0, 102.5) + talk(102.5, 400.0)
    val words = listOf(TranscriptWord(99.2, 99.9, " noh"), TranscriptWord(102.6, 102.9, " Nii"))
    expect(songs(frames, show, words.map { sentence(it) })).toEqual(emptyList())
  }

  @Test
  fun `should keep the talk the transcript missed beside a jingle`() {
    val frames = talk(0.0, 100.0) + song(100.0, 106.0) + talk(106.0, 400.0)
    val words = listOf(TranscriptWord(99.2, 99.9, " noh"), TranscriptWord(139.5, 139.9, " Nii"))
    expect(songs(frames, show, words.map { sentence(it) })).toEqual(listOf(100.0 to 105.5))
  }

  @Test
  fun `should cut a song between two words once`() {
    val frames = talk(0.0, 100.0) + song(100.0, 300.0) + talk(300.0, 400.0)
    val words = listOf(TranscriptWord(99.2, 99.9, " lõpp"), TranscriptWord(300.2, 300.5, " Tere"))
    expect(songs(frames, show, words.map { sentence(it) })).toEqual(listOf(100.0 to 299.5))
  }
}
