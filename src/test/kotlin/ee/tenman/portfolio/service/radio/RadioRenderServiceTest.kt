package ee.tenman.portfolio.service.radio

import ch.tutteli.atrium.api.fluent.en_GB.toBeLessThan
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.domain.Station
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import kotlin.io.path.listDirectoryEntries
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.sqrt

class RadioRenderServiceTest {
  @TempDir
  lateinit var directory: Path

  private val service = RadioRenderService()

  private fun duration(path: Path): Double = probe(path)["format"]["duration"].asString().toDouble()

  @Test
  fun `should join the kept spans with chapters`() {
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, taped(directory, "raw", 30))))
    val keep = listOf(2.0 to 10.0, 15.0 to 25.0)
    val episode = directory.resolve("episode.m4a")
    service.render(
      timeline(directory).spans,
      keep,
      chapters(keep, listOf(OutlineChapter(2.0, "Õhtu; uudised = #1")), PROGRAMME),
      "Keskpäevatund 17.10.2026",
      episode,
      Station.KUKU,
    )
    val found = probe(episode)
    expect((abs(duration(episode) - 18.0) <= 0.1) to found["chapters"].toList().map { it["tags"]["title"].asString() })
      .toEqual(true to listOf("Õhtu; uudised = #1", "Cut 1 (0:08) – Õhtu; uudised = #1"))
  }

  @Test
  fun `should tag the audio with the title it is given and the station as the artist`() {
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, silent(directory, "raw", 2))))
    val episode = directory.resolve("episode.m4a")
    service.render(timeline(directory).spans, listOf(0.0 to 2.0), listOf(0.0 to "Uudised"), "Nädal raadios", episode, Station.ARIPAEV)
    val tags = probe(episode)["format"]["tags"]
    expect(tags["title"].asString() to tags["artist"].asString()).toEqual("Nädal raadios" to "Äripäev")
  }

  @Test
  fun `should take each piece from the part that covers it`() {
    val parts =
      listOf(
        FixturePart("raw.mp3", 0.0, taped(directory, "raw", 10)),
        FixturePart("raw-part-002.mp3", 8.0, taped(directory, "raw-part-002", 10)),
      )
    writeRecording(directory, parts, "partial")
    val episode = directory.resolve("episode.m4a")
    service.render(timeline(directory).spans, listOf(5.0 to 15.0), listOf(0.0 to "Uudised"), "Keskpäevatund", episode, Station.KUKU)
    expect(abs(duration(episode) - 10.0) <= 0.1).toEqual(true)
  }

  @Test
  fun `should play each part from its own offset`() {
    val parts =
      listOf(
        FixturePart("raw.mp3", 0.0, taped(directory, "raw", 10)),
        FixturePart("raw-part-002.mp3", 8.0, silent(directory, "raw-part-002", 10)),
      )
    writeRecording(directory, parts, "partial")
    val episode = directory.resolve("episode.m4a")
    service.render(timeline(directory).spans, listOf(5.0 to 15.0), listOf(0.0 to "Uudised"), "Keskpäevatund", episode, Station.KUKU)
    val audio = decoded(episode)
    expect((loud(audio, 0.5, 4.5) > 1000) to (loud(audio, 5.5, 9.5) < 10)).toEqual(true to true)
  }

  @Test
  fun `should skip a piece too short to fade`() {
    val parts =
      listOf(
        FixturePart("raw.mp3", 0.0, taped(directory, "raw", 10)),
        FixturePart("raw-part-002.mp3", 10.0, taped(directory, "raw-part-002", 10)),
      )
    writeRecording(directory, parts, "partial")
    val episode = directory.resolve("episode.m4a")
    service.render(timeline(directory).spans, listOf(5.0 to 10.005), listOf(0.0 to "Uudised"), "Keskpäevatund", episode, Station.KUKU)
    expect(abs(duration(episode) - 5.0) <= 0.05).toEqual(true)
  }

  @Test
  fun `should report how far FFmpeg has got`() {
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, taped(directory, "raw", 30))))
    val shares = mutableListOf<Double>()
    val episode = directory.resolve("episode.m4a")
    service.render(
      timeline(directory).spans,
      listOf(2.0 to 28.0),
      listOf(0.0 to "Uudised"),
      "Keskpäevatund",
      episode,
      Station.KUKU,
      progress = { shares += it },
    )
    expect(shares.zipWithNext().all { (a, b) -> a <= b } to (shares.last() >= 0.9)).toEqual(true to true)
  }

  @Test
  fun `should bring a loud and a quiet show to the same loudness`() {
    val episodes =
      listOf("vali" to 0.4, "vaikne" to 0.1).map { (name, amplitude) ->
        val folder = Files.createDirectories(directory.resolve(name))
        writeRecording(folder, listOf(FixturePart("raw.mp3", 0.0, taped(folder, "raw", 20, "$amplitude*sin(2*PI*1000*t)"))))
        val episode = folder.resolve("episode.m4a")
        service.render(timeline(folder).spans, listOf(2.0 to 18.0), listOf(0.0 to "Uudised"), "Keskpäevatund", episode, Station.KUKU)
        episode
      }
    expect(episodes.map { (abs(level(it).first + 14) <= 0.5) to probe(it)["streams"][0]["sample_rate"].asString() })
      .toEqual(listOf(true to "48000", true to "48000"))
  }

  @Test
  fun `should turn a quiet show up only until its peaks reach the ceiling`() {
    val wave = "(0.02+0.28*lt(mod(t,2),0.1)*0.5*(1-cos(2*PI*t/0.1)))*sin(2*PI*1000*t)"
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, taped(directory, "raw", 20, wave))))
    val episode = directory.resolve("episode.m4a")
    service.render(timeline(directory).spans, listOf(2.0 to 18.0), listOf(0.0 to "Uudised"), "Keskpäevatund", episode, Station.KUKU)
    val (loudness, peak) = level(episode)
    expect((abs(peak + 1.5) <= 0.5) to (loudness < -16)).toEqual(true to true)
  }

  @Test
  fun `should leave a cut too quiet to measure at its level`() {
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, taped(directory, "raw", 10, "0.0001*sin(2*PI*1000*t)"))))
    val episode = directory.resolve("episode.m4a")
    service.render(timeline(directory).spans, listOf(2.0 to 8.0), listOf(0.0 to "Uudised"), "Keskpäevatund", episode, Station.KUKU)
    expect(decoded(episode).maxOf { abs(it.toInt()) }).toBeLessThan(100)
  }

  @Test
  fun `should not turn up a recording whose format changes partway`() {
    expect(level(switched(0.4, 0.05)).second).toBeLessThan(-1.0)
  }

  @Test
  fun `should bring a quiet recording whose format changes partway to the target loudness`() {
    expect(abs(level(switched(0.05, 0.0707)).first + 14) <= 0.5).toEqual(true)
  }

  @Test
  fun `should copy a clip out of an episode within a frame of the asked bounds`() {
    val clip = directory.resolve("klipp.m4a")
    service.clip(episode("saade", 30), 10.0, 20.0, clip)
    expect(abs(duration(clip) - 10.0) <= 0.05).toEqual(true)
  }

  @Test
  fun `should bring clips from a loud and a quiet episode to the same loudness`() {
    val clips =
      listOf("vali" to 0.4, "vaikne" to 0.05).map { (stem, amplitude) ->
        directory.resolve("$stem-klipp.m4a").also { service.clip(episode(stem, 20, amplitude), 2.0, 18.0, it) }
      }
    expect(clips.map { abs(level(it).first + 14) <= 0.5 }).toEqual(listOf(true, true))
  }

  @Test
  fun `should join clips from two episodes with a chapter per story`() {
    val digest = whooshed(emptyList(), 0.3)
    val titles = probe(digest)["chapters"].toList().map { it["tags"]["title"].asString() }
    expect((abs(duration(digest) - 18.0) <= 0.1) to titles).toEqual(true to listOf("Ust-Luga", "Telia"))
  }

  @Test
  fun `should mix a whoosh in where it is asked to start`() {
    val audio = decoded(whooshed())
    expect((loud(audio, 9.9, 10.4) > 100) to (loud(audio, 2.0, 9.5) < 10)).toEqual(true to true)
  }

  @Test
  fun `should mix a whoosh in at each start it is given`() {
    val audio = decoded(whooshed(listOf(2.0, 12.0)))
    expect(listOf(loud(audio, 2.15, 2.65) > 100, loud(audio, 12.15, 12.65) > 100, loud(audio, 3.0, 11.5) < 10))
      .toEqual(listOf(true, true, true))
  }

  @Test
  fun `should keep the length of a digest a whoosh is mixed into`() {
    expect(abs(duration(whooshed(listOf(17.5))) - 18.0) <= 0.1).toEqual(true)
  }

  @Test
  fun `should keep the chapters of a digest a whoosh is mixed into`() {
    expect(probe(whooshed())["chapters"].toList().map { it["tags"]["title"].asString() }).toEqual(listOf("Ust-Luga", "Telia"))
  }

  @Test
  fun `should leave no copy of the whoosh beside the digest`() {
    expect(whooshed().parent.listDirectoryEntries("whoosh*")).toEqual(emptyList())
  }

  @Test
  fun `should keep each story at its own level where a whoosh is mixed in`() {
    val audio = decoded(whooshed(amplitude = 0.3))
    expect(abs(20 * log10(loud(audio, 2.0, 9.0) / loud(audio, 13.0, 17.0))) <= 0.5).toEqual(true)
  }

  private fun whooshed(
    whooshes: List<Double> = listOf(9.75),
    amplitude: Double = 0.0,
  ): Path {
    val unused = directory.resolve("puudub.pcm")
    val spans =
      listOf(
        Span(0.0, 10.0, unused, 0.0, episode("esimene", 10, amplitude)),
        Span(10.0, 18.0, unused, 10.0, episode("teine", 8, amplitude)),
      )
    val digest = directory.resolve("nadal.m4a")
    val marks = listOf(0.0 to "Ust-Luga", 10.0 to "Telia")
    service.render(spans, listOf(0.0 to 10.0, 10.0 to 18.0), marks, "Nädal", digest, Station.KUKU, whooshes = whooshes)
    return digest
  }

  private fun loud(
    audio: ShortArray,
    start: Double,
    end: Double,
  ): Double = sqrt(((start * RATE).toInt() until (end * RATE).toInt()).map { audio[it].toDouble() * audio[it] }.average())

  private fun episode(
    stem: String,
    seconds: Int,
    amplitude: Double = 0.3,
  ): Path {
    val path = directory.resolve("$stem.m4a")
    ffmpeg("-f", "lavfi", "-i", "aevalsrc='$amplitude*sin(2*PI*440*t)':s=48000:d=$seconds", "-c:a", "aac", "-b:a", "96k", "$path")
    return path
  }

  private fun switched(
    first: Double,
    second: Double,
  ): Path {
    val teine = directory.resolve("teine.mp3")
    taped(directory, "esimene", 10, "$first*sin(2*PI*1000*t)")
    ffmpeg("-f", "lavfi", "-i", "aevalsrc='$second*sin(2*PI*1000*t)':s=44100:d=10", "-c:a", "libmp3lame", "$teine")
    Files.write(directory.resolve("raw.mp3"), Files.readAllBytes(directory.resolve("esimene.mp3")) + Files.readAllBytes(teine))
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, ShortArray(20 * RATE))))
    val episode = directory.resolve("episode.m4a")
    service.render(timeline(directory).spans, listOf(1.0 to 19.0), listOf(0.0 to "Uudised"), "Keskpäevatund", episode, Station.KUKU)
    return episode
  }

  private fun level(path: Path): Pair<Double, Double> {
    val command = listOf("ffmpeg", "-hide_banner", "-nostats", "-i", "$path", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-")
    val process = ProcessBuilder(command).redirectErrorStream(true).start()
    val output = process.inputStream.use { it.readBytes().decodeToString() }
    check(process.waitFor(60, TimeUnit.SECONDS) && process.exitValue() == 0) { "ffmpeg failed to measure $path" }
    val summary = output.substringAfterLast("Summary:")
    val read = { label: String -> checkNotNull(Regex("""\s$label:\s+(-?[\d.]+)""").find(summary)) { output }.groupValues[1].toDouble() }
    return read("I") to read("Peak")
  }
}
