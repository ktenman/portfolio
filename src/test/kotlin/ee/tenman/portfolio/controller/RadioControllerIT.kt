package ee.tenman.portfolio.controller

import ch.tutteli.atrium.api.fluent.en_GB.toBeGreaterThan
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.IntegrationTest
import ee.tenman.portfolio.configuration.JsonMapperFactory
import ee.tenman.portfolio.domain.JobExecution
import ee.tenman.portfolio.domain.JobStatus
import ee.tenman.portfolio.repository.JobExecutionRepository
import ee.tenman.portfolio.service.radio.DigestShow
import ee.tenman.portfolio.service.radio.EditList
import ee.tenman.portfolio.service.radio.KeptSpan
import ee.tenman.portfolio.service.radio.OutlineSummary
import ee.tenman.portfolio.service.radio.RadioDigestProgressService
import ee.tenman.portfolio.service.radio.RadioPositionService
import ee.tenman.portfolio.service.radio.RadioProperties
import ee.tenman.portfolio.service.radio.RadioStorageService
import ee.tenman.portfolio.service.radio.RecordingPart
import ee.tenman.portfolio.service.radio.RecordingState
import ee.tenman.portfolio.service.radio.RecordingStatus
import ee.tenman.portfolio.service.radio.Transcript
import ee.tenman.portfolio.service.radio.TranscriptSegment
import ee.tenman.portfolio.service.radio.ffmpeg
import ee.tenman.portfolio.service.radio.taped
import ee.tenman.portfolio.service.radio.writtenDigest
import jakarta.annotation.Resource
import org.hamcrest.Matchers.contains
import org.hamcrest.Matchers.startsWith
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.http.HttpHeaders.CONTENT_DISPOSITION
import org.springframework.http.HttpHeaders.CONTENT_RANGE
import org.springframework.http.HttpHeaders.CONTENT_TYPE
import org.springframework.http.HttpHeaders.RANGE
import org.springframework.http.MediaType.APPLICATION_JSON
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.LocalDate
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete as mvcDelete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get as mvcGet
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post as mvcPost
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put as mvcPut

@IntegrationTest
class RadioControllerIT {
  @Resource
  private lateinit var mockMvc: MockMvc

  @Resource
  private lateinit var radioProperties: RadioProperties

  @Resource
  private lateinit var radioStorageService: RadioStorageService

  @Resource
  private lateinit var jobExecutionRepository: JobExecutionRepository

  @Resource
  private lateinit var clock: Clock

  @Resource
  private lateinit var radioDigestProgressService: RadioDigestProgressService

  @Resource
  private lateinit var radioPositionService: RadioPositionService

  private lateinit var directory: Path

  @BeforeEach
  fun setup() {
    radioDigestProgressService.ended()
    radioProperties.recordings.toFile().deleteRecursively()
    directory = Files.createDirectories(radioProperties.recordings.resolve("2026-10-17"))
    val status = RecordingStatus(RecordingState.CAPTURED, 1792230900.0, 4200.0, listOf(RecordingPart("raw.mp3", 0.0)))
    Files.writeString(directory.resolve("status.json"), JsonMapperFactory.instance.writeValueAsString(status))
    Files.writeString(directory.resolve("episode.m4a"), "Keskpäevatund õ")
  }

  @Test
  fun `should pass Kuku on as MP3 when no live station is asked for`() {
    Files.deleteIfExists(Path.of(radioProperties.aripaevLive))
    val playlist = Files.createDirectories(Path.of(radioProperties.live).parent).resolve("stream.m3u8")
    val tone = arrayOf("-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "libmp3lame")
    ffmpeg(*tone, "-f", "hls", "-hls_list_size", "0", playlist.toString())
    val heard =
      mockMvc
        .perform(mvcGet("/api/radio/live"))
        .andExpect(status().isOk)
        .andExpect(header().string(CONTENT_TYPE, "audio/mpeg"))
        .andReturn()
        .response.contentAsByteArray
    expect(heard.size).toBeGreaterThan(0)
  }

  @Test
  fun `should pass on the live station asked for`() {
    Files.deleteIfExists(Path.of(radioProperties.live))
    val stream = Path.of(radioProperties.aripaevLive)
    Files.createDirectories(stream.parent)
    ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "libmp3lame", stream.toString())
    val heard =
      mockMvc
        .perform(mvcGet("/api/radio/live").param("station", "ARIPAEV"))
        .andReturn()
        .response.contentAsByteArray
    expect(heard.size).toBeGreaterThan(0)
  }

  @Test
  fun `should refuse a live station that does not exist`() {
    mockMvc.perform(mvcGet("/api/radio/live").param("station", "puudub")).andExpect(status().isBadRequest)
  }

  @Test
  fun `should name the last recording and when it ended`() {
    mockMvc.perform(mvcGet("/api/radio/station")).andExpect(status().isOk).andExpect(jsonPath("$[0].last.end").value(1792235100))
  }

  @Test
  fun `should give the format of the last finished recording while another is on air`() {
    Files.writeString(directory.resolve("raw.probe.json"), """{"streams":[{"codec_name":"mp3","bit_rate":"256000"}]}""")
    val running = Files.createDirectories(radioProperties.recordings.resolve("2026-10-18"))
    val status = RecordingStatus(RecordingState.RECORDING, 1792317300.0, 60.0, listOf(RecordingPart("raw.aac", 0.0)))
    Files.writeString(running.resolve("status.json"), JsonMapperFactory.instance.writeValueAsString(status))
    Files.writeString(running.resolve("raw.probe.json"), """{"streams":[{"codec_name":"aac","bit_rate":"130000"}]}""")
    mockMvc
      .perform(mvcGet("/api/radio/station"))
      .andExpect(jsonPath("$[0].format.bitRate").value(256_000))
  }

  @Test
  fun `should list one entry per station`() {
    mockMvc
      .perform(mvcGet("/api/radio/station"))
      .andExpect(jsonPath("$[*].station", contains("KUKU", "ARIPAEV", "ELMAR", "SKYPLUS", "RAADIO2", "VIKERRAADIO")))
  }

  @Test
  fun `should leave Kuku out of the day of Äripäev`() {
    mockMvc
      .perform(mvcGet("/api/radio/schedule").param("date", "2026-10-17").param("station", "ARIPAEV"))
      .andExpect(jsonPath("$.recorded").isEmpty)
  }

  @Test
  fun `should show every station on a day when none is asked for`() {
    mockMvc.perform(mvcGet("/api/radio/schedule").param("date", "2026-10-17")).andExpect(jsonPath("$.recorded[0]").exists())
  }

  @Test
  fun `should leave Kuku out of a search of Äripäev`() {
    val transcript = Transcript(listOf(TranscriptSegment(1.0, 2.5, "Tere, Keskpäevatund!")), emptyList())
    Files.writeString(directory.resolve("transcript.json"), JsonMapperFactory.instance.writeValueAsString(transcript))
    mockMvc
      .perform(mvcGet("/api/radio/search").param("q", "tere").param("station", "ARIPAEV"))
      .andExpect(jsonPath("$.groups").isEmpty)
  }

  @Test
  fun `should list the recordings`() {
    mockMvc.perform(mvcGet("/api/radio")).andExpect(status().isOk).andExpect(jsonPath("$[0].name").value("2026-10-17"))
  }

  @Test
  fun `should list the Week in Radio digests`() {
    writtenDigest(radioProperties.recordings, LocalDate.of(2026, 11, 16), listOf("Rünnakud Ust-Lugas"))
    mockMvc.perform(mvcGet("/api/radio/digests")).andExpect(jsonPath("$[0].recording.name").value("week-in-radio-2026-11-16"))
  }

  @Test
  fun `should answer no content while no digest builds`() {
    jobExecutionRepository.deleteAll()
    mockMvc.perform(mvcGet("/api/radio/digests/build")).andExpect(status().isNoContent)
  }

  @Test
  fun `should return today's failed digest build`() {
    jobExecutionRepository.deleteAll()
    val now = clock.instant()
    jobExecutionRepository.save(JobExecution("RadioDigestJob", now, now, 0, JobStatus.FAILURE, "The model gave no judgement õ"))
    mockMvc.perform(mvcGet("/api/radio/digests/build")).andExpect(jsonPath("$.failure.reason").value("The model gave no judgement õ"))
  }

  @Test
  fun `should title a failed digest build with its week`() {
    jobExecutionRepository.deleteAll()
    val now = clock.instant()
    jobExecutionRepository.save(JobExecution("RadioDigestJob", now, now, 0, JobStatus.FAILURE, "Mudel ei vastanud"))
    mockMvc.perform(mvcGet("/api/radio/digests/build")).andExpect(jsonPath("$.title").value(startsWith("Week in Radio ")))
  }

  @Test
  fun `should refuse a digest rebuild while a digest builds`() {
    radioDigestProgressService.started(DigestShow.WEEK, LocalDate.now(clock))
    mockMvc.perform(mvcPost("/api/radio/digests/DAY/build")).andExpect(status().isConflict)
  }

  @Test
  fun `should reject a rebuild of an unknown show`() {
    mockMvc.perform(mvcPost("/api/radio/digests/MONTH/build")).andExpect(status().isBadRequest)
  }

  @Test
  fun `should serve the episode of a digest by its name`() {
    writtenDigest(radioProperties.recordings, LocalDate.of(2026, 11, 16), listOf("Rünnakud Ust-Lugas"))
    mockMvc.perform(mvcGet("/api/radio/week-in-radio-2026-11-16/episode.m4a")).andExpect(content().bytes("Nädal raadios õ".toByteArray()))
  }

  @Test
  fun `should serve the recording state as the worker writes it`() {
    mockMvc.perform(mvcGet("/api/radio")).andExpect(jsonPath("$[0].status.state").value("captured"))
  }

  @Test
  fun `should serve a byte range of the episode`() {
    mockMvc
      .perform(mvcGet("/api/radio/2026-10-17/episode.m4a").header(RANGE, "bytes=0-3"))
      .andExpect(status().isPartialContent)
      .andExpect(header().string(CONTENT_RANGE, "bytes 0-3/17"))
  }

  @Test
  fun `should not offer the transcript as text`() {
    val transcript = Transcript(listOf(TranscriptSegment(1.0, 2.5, "Tere, Keskpäevatund!")), emptyList())
    Files.writeString(directory.resolve("transcript.json"), JsonMapperFactory.instance.writeValueAsString(transcript))
    mockMvc
      .perform(mvcGet("/api/radio/2026-10-17/transcript.txt"))
      .andExpect(status().isNotFound)
  }

  @Test
  fun `should not offer the transcript as subtitles`() {
    val transcript = Transcript(listOf(TranscriptSegment(1.0, 2.5, "Tere, Keskpäevatund!")), emptyList())
    Files.writeString(directory.resolve("transcript.json"), JsonMapperFactory.instance.writeValueAsString(transcript))
    mockMvc
      .perform(mvcGet("/api/radio/2026-10-17/transcript.srt"))
      .andExpect(status().isNotFound)
  }

  @Test
  fun `should find where a word was said`() {
    val transcript = Transcript(listOf(TranscriptSegment(1.0, 2.5, "Tere, Keskpäevatund!")), emptyList())
    Files.writeString(directory.resolve("transcript.json"), JsonMapperFactory.instance.writeValueAsString(transcript))
    mockMvc
      .perform(mvcGet("/api/radio/search").param("q", "tere"))
      .andExpect(status().isOk)
      .andExpect(jsonPath("$.groups[0].lines[0].text[0].text").value("Tere"))
      .andExpect(jsonPath("$.groups[0].lines[0].text[0].mark").value(true))
  }

  @Test
  fun `should save a byte range of the episode under the programme and its day`() {
    mockMvc
      .perform(mvcGet("/api/radio/2026-10-17/episode.m4a").header(RANGE, "bytes=0-3"))
      .andExpect(
        header().string(
          CONTENT_DISPOSITION,
          "attachment; filename=\"Keskpaeevatund 2026-10-17.m4a\"; filename*=UTF-8''Keskp%C3%A4evatund%202026-10-17.m4a",
        ),
      )
  }

  @Test
  fun `should serve a byte range of an episode kept only in the bucket`() {
    radioStorageService.store()
    Files.deleteIfExists(directory.resolve("episode.m4a"))
    mockMvc
      .perform(mvcGet("/api/radio/2026-10-17/episode.m4a").header(RANGE, "bytes=4-7"))
      .andExpect(status().isPartialContent)
      .andExpect(content().bytes("päe".toByteArray()))
  }

  @Test
  fun `should not serve the status file`() {
    mockMvc.perform(mvcGet("/api/radio/2026-10-17/status.json")).andExpect(status().isNotFound)
  }

  @Test
  fun `should not find an unknown recording`() {
    mockMvc.perform(mvcGet("/api/radio/2026-10-31/episode.m4a")).andExpect(status().isNotFound)
  }

  @Test
  fun `should serve the transcript grouped by topic`() {
    val transcript = Transcript(listOf(TranscriptSegment(1.0, 2.5, "Tere, Keskpäevatund!")), emptyList())
    Files.writeString(directory.resolve("transcript.json"), JsonMapperFactory.instance.writeValueAsString(transcript))
    mockMvc
      .perform(mvcGet("/api/radio/2026-10-17/transcript"))
      .andExpect(jsonPath("$[0].lines[0].text").value("Tere, Keskpäevatund!"))
  }

  @Test
  fun `should send an empty cut for a topic`() {
    val transcript = Transcript(listOf(TranscriptSegment(1.0, 2.5, "Õhtu uudised")), emptyList())
    Files.writeString(directory.resolve("transcript.json"), JsonMapperFactory.instance.writeValueAsString(transcript))
    mockMvc
      .perform(mvcGet("/api/radio/2026-10-17/transcript"))
      .andExpect(jsonPath("$[0].cut").hasJsonPath())
  }

  @Test
  fun `should send an empty episode start for a section outside the episode`() {
    val transcript = Transcript(listOf(TranscriptSegment(1.0, 2.5, "Õhtu uudised")), emptyList())
    Files.writeString(directory.resolve("transcript.json"), JsonMapperFactory.instance.writeValueAsString(transcript))
    mockMvc
      .perform(mvcGet("/api/radio/2026-10-17/transcript"))
      .andExpect(jsonPath("$[0].episodeStart").hasJsonPath())
  }

  @Test
  fun `should not find the transcript of a recording without one`() {
    mockMvc.perform(mvcGet("/api/radio/2026-10-17/transcript")).andExpect(status().isNotFound)
  }

  @Test
  fun `should accept a review with no content`() {
    taped(directory, "raw", 60)
    val outline = OutlineSummary(null, 1, 1, 1)
    val edit = EditList(listOf(KeptSpan(761.5, 3837.38)), 3075.88, emptyList(), emptyList(), emptyList(), outline, emptyList(), false, "")
    Files.writeString(directory.resolve("edit-list.json"), JsonMapperFactory.instance.writeValueAsString(edit))
    mockMvc
      .perform(mvcPut("/api/radio/2026-10-17/cuts").contentType(APPLICATION_JSON).content("""{"removed":[]}"""))
      .andExpect(status().isNoContent)
  }

  @Test
  fun `should reject a cut the recording does not have`() {
    val outline = OutlineSummary(null, 1, 1, 1)
    val edit = EditList(listOf(KeptSpan(761.5, 3837.38)), 3075.88, emptyList(), emptyList(), emptyList(), outline, emptyList(), false, "")
    Files.writeString(directory.resolve("edit-list.json"), JsonMapperFactory.instance.writeValueAsString(edit))
    mockMvc
      .perform(
        mvcPut(
          "/api/radio/2026-10-17/cuts",
        ).contentType(APPLICATION_JSON).content("""{"removed":[5]}"""),
      ).andExpect(status().isBadRequest)
  }

  @Test
  fun `should not add a cut by hand to a recording without an edit list`() {
    mockMvc
      .perform(mvcPost("/api/radio/2026-10-17/cuts/manual").contentType(APPLICATION_JSON).content("""{"start":20.0,"end":40.0}"""))
      .andExpect(status().isNotFound)
  }

  @Test
  fun `should ask for the cuts of a programme the recording holds`() {
    mockMvc
      .perform(mvcPost("/api/radio/2026-10-17/cuts/find").contentType(APPLICATION_JSON).content("""{"programme":"Keskpäevatund"}"""))
      .andExpect(status().isNoContent)
  }

  @Test
  fun `should reject the cuts of a programme the recording does not hold`() {
    mockMvc
      .perform(mvcPost("/api/radio/2026-10-17/cuts/find").contentType(APPLICATION_JSON).content("""{"programme":"Tarkade klubi"}"""))
      .andExpect(status().isBadRequest)
  }

  @Test
  fun `should not find the cuts of a recording without a transcript`() {
    mockMvc.perform(mvcGet("/api/radio/2026-10-17/cuts")).andExpect(status().isNotFound)
  }

  @Test
  fun `should not find the jingle of a recording without an edit list`() {
    mockMvc
      .perform(mvcPut("/api/radio/2026-10-17/cuts/1/jingle").contentType(APPLICATION_JSON).content("""{"saved":true}"""))
      .andExpect(status().isNotFound)
  }

  @Test
  fun `should delete a recording`() {
    mockMvc.perform(mvcDelete("/api/radio/2026-10-17")).andExpect(status().isNoContent)
  }

  @Test
  fun `should refuse to delete a recording on air`() {
    val onAir = RecordingStatus(RecordingState.RECORDING, 1792230900.0, 60.0, listOf(RecordingPart("raw.mp3", 0.0)))
    Files.writeString(directory.resolve("status.json"), JsonMapperFactory.instance.writeValueAsString(onAir))
    mockMvc.perform(mvcDelete("/api/radio/2026-10-17")).andExpect(status().isConflict)
  }

  @Test
  fun `should start a recording the listener has not heard at the beginning`() {
    place("mari.tamm@näide.ee").andExpect(jsonPath("$.seconds").value(0.0))
  }

  @Test
  fun `should remember where the listener left a recording`() {
    leave("mari.tamm@näide.ee", 1400.5)
    place("mari.tamm@näide.ee").andExpect(jsonPath("$.seconds").value(1400.5))
  }

  @Test
  fun `should remember the last place the listener left a recording`() {
    leave("mari.tamm@näide.ee", 1400.5)
    leave("mari.tamm@näide.ee", 2296.5)
    place("mari.tamm@näide.ee").andExpect(jsonPath("$.seconds").value(2296.5))
  }

  @Test
  fun `should keep where each listener left a recording apart`() {
    leave("mari.tamm@näide.ee", 1400.5)
    place("jüri.kask@näide.ee").andExpect(jsonPath("$.seconds").value(0.0))
  }

  @Test
  fun `should forget where every listener left a replaced recording`() {
    leave("mari.tamm@näide.ee", 1400.5)
    radioPositionService.forget("2026-10-17")
    place("mari.tamm@näide.ee").andExpect(jsonPath("$.seconds").value(0.0))
  }

  @Test
  fun `should refuse to say where a recording was left without a listener`() {
    mockMvc.perform(mvcGet("/api/radio/2026-10-17/position")).andExpect(status().isBadRequest)
  }

  @Test
  fun `should find an empty player for a new listener`() {
    player("uus.kuulaja@näide.ee")
      .andExpect(status().isOk)
      .andExpect(jsonPath("$.recording").doesNotExist())
      .andExpect(jsonPath("$.station").doesNotExist())
      .andExpect(jsonPath("$.spot").doesNotExist())
      .andExpect(jsonPath("$.rate").doesNotExist())
  }

  @Test
  fun `should keep the open recording per listener`() {
    choose("mari.player@näide.ee", """{"recording":"2026-10-17"}""")
    player("jüri.player@näide.ee").andExpect(jsonPath("$.recording").doesNotExist())
  }

  @Test
  fun `should return the summary of the open recording`() {
    choose("liis.player@näide.ee", """{"recording":"2026-10-17"}""")
    player("liis.player@näide.ee").andExpect(jsonPath("$.recording.name").value("2026-10-17"))
  }

  @Test
  fun `should bring back no recording that has gone`() {
    choose("peeter.player@näide.ee", """{"recording":"2026-10-17-1155-keskpäev"}""")
    player("peeter.player@näide.ee").andExpect(status().isOk).andExpect(jsonPath("$.recording").doesNotExist())
  }

  @Test
  fun `should swap the recording for a station`() {
    choose("õie.player@näide.ee", """{"recording":"2026-10-17"}""")
    choose("õie.player@näide.ee", """{"station":"ARIPAEV"}""")
    player("õie.player@näide.ee")
      .andExpect(jsonPath("$.recording").doesNotExist())
      .andExpect(jsonPath("$.station").value("ARIPAEV"))
  }

  @Test
  fun `should clear what is open and keep the spot when closed`() {
    choose("ülle.player@näide.ee", """{"recording":"2026-10-17"}""")
    drop("ülle.player@näide.ee", """{"x":0.25,"y":1.0}""")
    choose("ülle.player@näide.ee", """{"recording":null,"station":null}""")
    player("ülle.player@näide.ee")
      .andExpect(jsonPath("$.recording").doesNotExist())
      .andExpect(jsonPath("$.spot.x").value(0.25))
  }

  @Test
  fun `should keep what is open when the spot moves`() {
    choose("ain.player@näide.ee", """{"station":"KUKU"}""")
    drop("ain.player@näide.ee", """{"x":0.0,"y":0.5}""")
    player("ain.player@näide.ee").andExpect(jsonPath("$.station").value("KUKU"))
  }

  @Test
  fun `should save a spot before anything was opened`() {
    drop("eeva.player@näide.ee", """{"x":0.5,"y":0.5}""")
    player("eeva.player@näide.ee").andExpect(jsonPath("$.spot.y").value(0.5))
  }

  @Test
  fun `should refuse a spot outside the free room`() {
    put("/api/radio/player/spot", "tõnu.player@näide.ee", """{"x":1.5,"y":0.0}""").andExpect(status().is5xxServerError)
  }

  @Test
  fun `should keep the last speed a listener chose`() {
    pace("kärt.player@näide.ee", 1.5)
    pace("kärt.player@näide.ee", 1.1)
    player("kärt.player@näide.ee").andExpect(jsonPath("$.rate").value(1.1))
  }

  @Test
  fun `should keep the speed apart per listener`() {
    pace("märt.player@näide.ee", 1.5)
    pace("jaan.player@näide.ee", 2.0)
    player("märt.player@näide.ee").andExpect(jsonPath("$.rate").value(1.5))
  }

  @Test
  fun `should keep what is open when the speed changes`() {
    choose("siim.player@näide.ee", """{"station":"KUKU"}""")
    pace("siim.player@näide.ee", 1.25)
    player("siim.player@näide.ee").andExpect(jsonPath("$.station").value("KUKU"))
  }

  @Test
  fun `should keep the speed when a recording opens`() {
    pace("käthe.player@näide.ee", 2.0)
    choose("käthe.player@näide.ee", """{"recording":"2026-10-17"}""")
    player("käthe.player@näide.ee").andExpect(jsonPath("$.rate").value(2.0))
  }

  @ParameterizedTest
  @ValueSource(doubles = [0.25, 9.0])
  fun `should refuse a speed outside half to four times`(rate: Double) {
    put("/api/radio/player/rate", "tiit.player@näide.ee", """{"rate":$rate}""").andExpect(status().is5xxServerError)
  }

  private fun player(listener: String) = mockMvc.perform(mvcGet("/api/radio/player").header(LISTENER, listener))

  private fun put(
    path: String,
    listener: String,
    body: String,
  ) = mockMvc.perform(mvcPut(path).header(LISTENER, listener).contentType(APPLICATION_JSON).content(body))

  private fun choose(
    listener: String,
    choice: String,
  ) {
    put("/api/radio/player", listener, choice).andExpect(status().isNoContent)
  }

  private fun drop(
    listener: String,
    spot: String,
  ) {
    put("/api/radio/player/spot", listener, spot).andExpect(status().isNoContent)
  }

  private fun pace(
    listener: String,
    rate: Double,
  ) {
    put("/api/radio/player/rate", listener, """{"rate":$rate}""").andExpect(status().isNoContent)
  }

  private fun place(listener: String) = mockMvc.perform(mvcGet("/api/radio/2026-10-17/position").header(LISTENER, listener))

  private fun leave(
    listener: String,
    seconds: Double,
  ) {
    mockMvc
      .perform(
        mvcPut("/api/radio/2026-10-17/position")
          .header(LISTENER, listener)
          .contentType(APPLICATION_JSON)
          .content("""{"seconds":$seconds}"""),
      ).andExpect(status().isNoContent)
  }
}

private const val LISTENER = "X-User-Id"
