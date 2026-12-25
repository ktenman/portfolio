package ee.tenman.portfolio.service.radio

import ch.tutteli.atrium.api.fluent.en_GB.toContain
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.fluent.en_GB.toHaveSize
import ch.tutteli.atrium.api.fluent.en_GB.toThrow
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.JsonMapperFactory
import ee.tenman.portfolio.domain.RadioProgramme
import ee.tenman.portfolio.exception.RecordingInProgressException
import ee.tenman.portfolio.repository.RadioProgrammeRepository
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.runs
import io.mockk.verify
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class RadioArchiveServiceTest {
  @TempDir
  lateinit var recordings: Path

  private val reviewService =
    mockk<RadioReviewService> {
      every { pending(any()) } returns null
      every { progress(any()) } returns null
      every { failure(any()) } returns null
    }

  private val clock = Clock.fixed(Instant.parse("2026-10-18T10:00:00Z"), ZoneOffset.UTC)

  private val progress = RadioProgressService(clock, mockk(relaxed = true))

  private val storage =
    mockk<RadioStorageService> {
      every { resource(any(), any()) } returns null
      every { delete(any()) } just runs
      every { hold(any<() -> Any?>()) } answers { firstArg<() -> Any?>().invoke() }
    }

  private val programmes = mockk<RadioProgrammeRepository> { every { findByUncutSinceNotNull() } returns emptyList() }

  private val service by lazy { archive(RadioProperties(recordings = recordings), clock) }

  private fun recording(
    name: String,
    state: RecordingState = RecordingState.CAPTURED,
    programmes: List<String> = listOf(PROGRAMME),
    slot: Slot? = null,
  ): Path {
    val directory = Files.createDirectories(recordings.resolve(name))
    val status = RecordingStatus(state, 1792230900.0, 4200.0, listOf(RecordingPart("raw.mp3", 0.0)), programmes, slot = slot)
    Files.writeString(directory.resolve(STATUS_FILE), JsonMapperFactory.instance.writeValueAsString(status))
    Files.write(directory.resolve("raw.mp3"), ByteArray(1500))
    return directory
  }

  private fun transcribed(directory: Path): Path {
    val transcript =
      Transcript(
        listOf(TranscriptSegment(1.0, 2.5, "Tere, Keskpäevatund!")),
        listOf(TranscriptWord(1.0, 1.4, " Tere,"), TranscriptWord(1.5, 2.5, " Keskpäevatund!")),
      )
    Files.writeString(directory.resolve(TRANSCRIPT_FILE), JsonMapperFactory.instance.writeValueAsString(transcript))
    return directory
  }

  private val shared = listOf(PROGRAMME, "Tarkade klubi")

  @Test
  fun `should refuse the cuts of a programme the recording does not hold`() {
    recording("2026-10-24-1155-keskpaevatund")
    expect { service.find("2026-10-24-1155-keskpaevatund", CutChoice("Tarkade klubi")) }.toThrow<IllegalArgumentException>()
  }

  @Test
  fun `should find no recording to ask cuts of under an unknown name`() {
    expect(service.find("2026-10-24-1155-keskpaevatund", CutChoice(PROGRAMME))).toEqual(false)
  }

  @Test
  fun `should try a failed recording again when its cuts are asked for`() {
    val directory = recording("2026-10-24-1155-keskpaevatund-tarkade-klubi", programmes = shared)
    Files.writeString(directory.resolve("episode-failed.json"), """{"reason":"Katki","failedAt":"2026-10-24T11:10:00Z"}""")
    service.find(directory.fileName.toString(), CutChoice("Tarkade klubi"))
    expect(Files.exists(directory.resolve("episode-failed.json"))).toEqual(false)
  }

  @Test
  fun `should queue the cuts of every programme in a recording without being asked`() {
    transcribed(recording("2026-10-24-1155-keskpaevatund-tarkade-klubi-ilmaparandaja", programmes = shared + "Ilmaparandaja"))
    expect(
      service
      .recordings()
      .single()
      .programmeCuts
      .map { it.state },
        ).toEqual(
      listOf(ProgrammeCutState.QUEUED, ProgrammeCutState.QUEUED, ProgrammeCutState.QUEUED),
    )
  }

  @Test
  fun `should show a failed search for every programme still to find`() {
    val directory = recording("2026-10-24-1155-keskpaevatund")
    Files.writeString(directory.resolve("episode-failed.json"), """{"reason":"Katki","failedAt":"2026-10-24T11:10:00Z"}""")
    expect(service.recordings().single().programmeCuts).toEqual(listOf(ProgrammeCuts(PROGRAMME, ProgrammeCutState.FAILED)))
  }

  @Test
  fun `should queue a programme behind the one being searched`() {
    val directory = transcribed(recording("2026-10-24-1155-keskpaevatund-tarkade-klubi", programmes = shared))
    progress.start(
      directory.fileName.toString(),
      listOf(CutStage(PROGRAMME, CutStep.SILENCE, null, 1.0), CutStage("Tarkade klubi", CutStep.BOUNDARIES, null, 1.0)),
    )
    expect(
      service
        .recordings()
        .single()
        .programmeCuts
        .last(),
    ).toEqual(ProgrammeCuts("Tarkade klubi", ProgrammeCutState.QUEUED, after = PROGRAMME))
  }

  @Test
  fun `should show the progress of the programme being searched`() {
    val directory = transcribed(recording("2026-10-24-1155-keskpaevatund"))
    progress.start(directory.fileName.toString(), listOf(CutStage(PROGRAMME, CutStep.SILENCE, null, 1.0)))
    expect(
      service
      .recordings()
      .single()
      .programmeCuts
      .single()
      .progress
      ?.step,
        ).toEqual(CutStep.SILENCE)
  }

  @Test
  fun `should wait for the transcript of a recording still being written`() {
    recording("2026-10-24-1155-keskpaevatund", RecordingState.RECORDING)
    expect(
      service
      .recordings()
      .single()
      .programmeCuts
      .single()
      .state,
        ).toEqual(ProgrammeCutState.WAITING)
  }

  @Test
  fun `should list recordings newest first`() {
    recording("2026-10-17")
    recording("2026-10-24", RecordingState.RECORDING)
    expect(service.recordings().map { it.name }).toEqual(listOf("2026-10-24", "2026-10-17"))
  }

  @Test
  fun `should list a recording in progress without a transcript or episode`() {
    recording("2026-10-24", RecordingState.RECORDING)
    val found = service.recordings().single()
    expect(listOf(found.transcribed, found.editList, found.episodeBytes)).toEqual(listOf(false, null, null))
  }

  @Test
  fun `should give the size of the recorded parts and the episode`() {
    Files.write(recording("2026-10-17").resolve("episode.m4a"), ByteArray(700))
    val found = service.recordings().single()
    expect(found.sizeBytes to found.episodeBytes).toEqual(1500L to 700L)
  }

  @Test
  fun `should read the format of the first part from its probe`() {
    val probe = """{"streams":[{"codec_name":"mp3","bit_rate":"256000","channels":2}]}"""
    Files.writeString(recording("2026-10-17").resolve("raw.probe.json"), probe)
    expect(service.recordings().single().format).toEqual(AudioFormat("mp3", 256_000))
  }

  @Test
  fun `should read the format of a part kept as m4a from its probe`() {
    val directory = recording("2026-10-17")
    val status = RecordingStatus(RecordingState.CAPTURED, 1792230900.0, 4200.0, listOf(RecordingPart("raw.m4a", 0.0)))
    Files.writeString(directory.resolve(STATUS_FILE), JsonMapperFactory.instance.writeValueAsString(status))
    Files.writeString(directory.resolve("raw.probe.json"), """{"streams":[{"codec_name":"aac","bit_rate":"130000","channels":2}]}""")
    expect(service.recordings().single().format).toEqual(AudioFormat("aac", 130_000))
  }

  @Test
  fun `should take raw parts in mp3, aac and m4a as audio but no unfinished copy`() {
    expect(listOf("raw.mp3", "raw.aac", "raw.m4a", "raw-part-002.m4a", "raw.m4a.tmp").map(AUDIO::matches))
      .toEqual(listOf(true, true, true, true, false))
  }

  @Test
  fun `should count a drop of the stream for each part after the first`() {
    val directory = recording("2026-10-17")
    val parts = listOf(RecordingPart("raw.mp3", 0.0), RecordingPart("raw-part-002.mp3", 9.5), RecordingPart("raw-part-003.mp3", 19.0))
    val status = RecordingStatus(RecordingState.CAPTURED, 1792230900.0, 4200.0, parts)
    Files.writeString(directory.resolve(STATUS_FILE), JsonMapperFactory.instance.writeValueAsString(status))
    expect(service.recordings().single().drops).toEqual(2)
  }

  @Test
  fun `should span a recording over the airing it was planned for`() {
    recording("2026-10-18-1200-keskpaevatund", slot = Slot(1792230930, 1792235070))
    expect(service.recordings().single().span).toEqual(Slot(1792230930, 1792235070))
  }

  @Test
  fun `should span a recording that began after its airing from its own start`() {
    recording("2026-10-18-1150-keskpaevatund", slot = Slot(1792230300, 1792235070))
    expect(service.recordings().single().span).toEqual(Slot(1792230900, 1792235070))
  }

  @Test
  fun `should span a recording made without a plan over its own length`() {
    recording("2026-10-18-1023-kuku")
    expect(service.recordings().single().span).toEqual(Slot(1792230900, 1792235100))
  }

  @Test
  fun `should skip a directory without a status`() {
    Files.createDirectories(recordings.resolve("tühi"))
    expect(service.recordings()).toEqual(emptyList())
  }

  @Test
  fun `should list the other recordings when one has a broken edit list`() {
    Files.writeString(recording("2026-10-17").resolve("edit-list.json"), "{\"keep\":")
    recording("2026-10-24")
    expect(service.recordings().map { it.name }).toEqual(listOf("2026-10-24"))
  }

  @Test
  fun `should skip a directory whose name cannot be addressed`() {
    recording("Keskpäevatund")
    expect(service.recordings()).toEqual(emptyList())
  }

  @Test
  fun `should list nothing when the recordings directory is missing`() {
    Files.delete(recordings)
    expect(service.recordings()).toEqual(emptyList())
  }

  @Test
  fun `should give the transcript as lines with their words`() {
    transcribed(recording("2026-10-17"))
    val line = service.transcript("2026-10-17")?.single()
    expect(line?.words?.map { it.word }).toEqual(listOf(" Tere,", " Keskpäevatund!"))
  }

  @Test
  fun `should group a transcript without an edit list under the programme title`() {
    transcribed(recording("2026-10-17"))
    expect(service.sections("2026-10-17")?.map { it.title to it.lines.size }).toEqual(listOf(PROGRAMME to 1))
  }

  @Test
  fun `should mark the transcript line the show starts inside`() {
    val directory = recording("2026-10-17")
    edited(directory)
    val transcript =
      Transcript(
        listOf(TranscriptSegment(760.0, 763.0, " Tere päevast!")),
        listOf(TranscriptWord(760.0, 761.0, " Tere"), TranscriptWord(762.0, 763.0, " päevast!")),
      )
    Files.writeString(directory.resolve(TRANSCRIPT_FILE), JsonMapperFactory.instance.writeValueAsString(transcript))
    expect(
      service
      .transcript("2026-10-17")
      ?.single()
      ?.split
      ?.kind,
        ).toEqual(CutKind.BEFORE)
  }

  @Test
  fun `should find no transcript for a recording that has none`() {
    recording("2026-10-24", RecordingState.RECORDING)
    expect(service.transcript("2026-10-24")).toEqual(null)
  }

  @Test
  fun `should refuse a name that leaves the recordings directory`() {
    transcribed(recording("2026-10-17"))
    expect(service.transcript("../${recordings.fileName}/2026-10-17")).toEqual(null)
  }

  @Test
  fun `should keep a recording uncut when its show was kept uncut before it started`() {
    recording("2026-10-17", programmes = listOf("Eesti TOP 7"))
    every { programmes.findByUncutSinceNotNull() } returns
      listOf(RadioProgramme(7, "Eesti TOP 7", "eesti-top-7", uncutSince = Instant.ofEpochSecond(1792230000)))
    expect(service.recordings().single().uncut).toEqual(true)
  }

  @Test
  fun `should leave a recording cut when its show was kept uncut after it started`() {
    recording("2026-10-17", programmes = listOf("Eesti TOP 7"))
    every { programmes.findByUncutSinceNotNull() } returns
      listOf(RadioProgramme(7, "Eesti TOP 7", "eesti-top-7", uncutSince = Instant.ofEpochSecond(1792231000)))
    expect(service.recordings().single().uncut).toEqual(false)
  }

  @Test
  fun `should serve the raw audio`() {
    recording("2026-10-17")
    expect(service.file("2026-10-17", "raw.mp3")?.contentLength()).toEqual(1500L)
  }

  @Test
  fun `should serve no file outside the audio and transcripts`() {
    recording("2026-10-17")
    expect(service.file("2026-10-17", STATUS_FILE)).toEqual(null)
  }

  @Test
  fun `should serve no file that is missing`() {
    recording("2026-10-17")
    expect(service.file("2026-10-17", "episode.m4a")).toEqual(null)
  }

  @Test
  fun `should hold the raw audio while it reviews the cuts`() {
    val directory = recording("2026-10-17")
    edited(directory)
    every { reviewService.review(directory, listOf(KeptSpan(761.5, 4200.0))) } returns true
    service.review("2026-10-17", CutReview(listOf(0)))
    verify { storage.hold(any<() -> Any?>()) }
  }

  @Test
  fun `should keep what lies between the removed cuts`() {
    val directory = recording("2026-10-17")
    edited(directory)
    every { reviewService.review(directory, listOf(KeptSpan(761.5, 4200.0))) } returns true
    expect(service.review("2026-10-17", CutReview(listOf(0)))).toEqual(true)
  }

  @Test
  fun `should serve the cuts of a recording with the ones the keep list removes`() {
    edited(recording("2026-10-17"))
    expect(
      service
      .recordings()
      .single()
      .cuts
      .map { it.kind to it.removed },
        ).toEqual(listOf(CutKind.BEFORE to true))
  }

  @Test
  fun `should quote the transcript around each cut of a recording`() {
    val directory = recording("2026-10-17")
    transcribed(directory)
    edited(directory)
    expect(service.contexts("2026-10-17")?.map { it.before?.text to it.after?.text }).toEqual(listOf(null to null))
  }

  @Test
  fun `should find no cut context for a recording without a transcript`() {
    edited(recording("2026-10-17"))
    expect(service.contexts("2026-10-17")).toEqual(null)
  }

  @Test
  fun `should name the programme of a recording`() {
    recording("2026-10-17")
    expect(service.recordings().single().programme).toEqual("Keskpäevatund")
  }

  @Test
  fun `should serve the timeline of a recording`() {
    edited(recording("2026-10-17"))
    expect(
      service
      .recordings()
      .single()
      .timeline
      .map { it.title },
        ).toEqual(listOf("Before the show", null))
  }

  @Test
  fun `should find no review for a recording without an edit list`() {
    recording("2026-10-17")
    expect(service.review("2026-10-17", CutReview(emptyList()))).toEqual(false)
  }

  @Test
  fun `should serve the kept audio without the gap between the parts`() {
    val directory = Files.createDirectories(recordings.resolve("2026-10-17"))
    writeRecording(
      directory,
      listOf(FixturePart("raw.mp3", 0.0, constant(10.0, 0)), FixturePart("raw-part-002.mp3", 15.0, constant(10.0, 0))),
    )
    edited(directory, listOf(KeptSpan(2.0, 22.0)))
    expect(service.recordings().single().audible).toEqual(listOf(KeptSpan(2.0, 10.0), KeptSpan(15.0, 22.0)))
  }

  @Test
  fun `should say a transcribed recording has its transcript`() {
    transcribed(recording("2026-10-17"))
    expect(service.recordings().single().transcriptState).toEqual(TranscriptState.TRANSCRIBED)
  }

  @Test
  fun `should ignore an old transcript check`() {
    val directory = transcribed(recording("2026-10-17"))
    Files.writeString(directory.resolve("transcript-checked.json"), """{"checkedAt":"2026-10-18T10:00:00Z"}""")
    expect(service.recordings().single().transcriptState).toEqual(TranscriptState.TRANSCRIBED)
  }

  @Test
  fun `should say a recording in progress has its transcript still coming`() {
    recording("2026-10-24", RecordingState.RECORDING)
    expect(service.recordings().single().transcriptState).toEqual(TranscriptState.RECORDING)
  }

  @Test
  fun `should name the speech model of a transcript by its short name and revision`() {
    Files.writeString(
      recording("2026-10-17").resolve(TRANSCRIPT_FILE),
      """{"model":"TalTechNLP/streaming-zipformer-large.et-en","revision":"2812262bd4fd5d4327dc09ca0e6c19e8a32a03d6"}""",
    )
    expect(service.recordings().map { it.speech?.label }).toEqual(listOf("Zipformer · 2812262"))
  }

  @Test
  fun `should name the sounds model of a recording by its short name and dated revision`() {
    Files.writeString(recording("2026-10-17").resolve(SOUNDS_FILE), """{"model":"ced-tiny int8","revision":"2024-04-19","frames":[]}""")
    expect(service.recordings().map { it.sounds?.label }).toEqual(listOf("CED-tiny · 2024-04-19"))
  }

  @Test
  fun `should name no speech model for a transcript made without a revision`() {
    Files.writeString(
      recording("2026-10-17").resolve(TRANSCRIPT_FILE),
      """{"model":"/model/ct2","options":{"language":"et"},"segments":[],"words":[]}""",
    )
    expect(service.recordings().single().speech).toEqual(null)
  }

  @Test
  fun `should read the speech model from the head of a transcript alone`() {
    Files.writeString(
      recording("2026-10-17").resolve(TRANSCRIPT_FILE),
      """{"model":"TalTechNLP/streaming-zipformer-large.et-en","revision":"2812262bd4fd5d4327dc09ca0e6c19e8a32a03d6","segments":[""",
    )
    expect(service.recordings().map { it.speech?.revision }).toEqual(listOf("2812262bd4fd5d4327dc09ca0e6c19e8a32a03d6"))
  }

  @Test
  fun `should name a model it does not know by its id`() {
    expect(ModelVersion("openai/whisper-large-v3-turbo", "41f01f3fe87f28c78e2fbf8b568835947dd65ed9").label)
      .toEqual("openai/whisper-large-v3-turbo · 41f01f3")
  }

  @Test
  fun `should say the cuts of an edit list nobody has reviewed are suggested`() {
    edited(recording("2026-10-17"))
    expect(service.recordings().single().cutState).toEqual(CutState.SUGGESTED)
  }

  @Test
  fun `should say a recording without an edit list has no cuts yet`() {
    recording("2026-10-17")
    expect(service.recordings().single().cutState).toEqual(CutState.NONE)
  }

  @Test
  fun `should find no review for an unknown recording`() {
    expect(service.review("2026-10-31", CutReview(emptyList()))).toEqual(false)
  }

  private fun jingled(saved: String? = null): Path {
    val directory = Files.createDirectories(recordings.resolve("2026-10-17"))
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, noise(10.0))))
    val boundaries =
      listOf(
        Boundary("show starts", 1.0, "digital silence", false),
        Boundary("break 1 starts", 3.0, "digital silence", false),
        Boundary("break 1 ends", 6.0, "station jingle, r=0.93", false, JingleMatch(6.5, 0.93, saved)),
      )
    edited(directory, listOf(KeptSpan(1.0, 3.0), KeptSpan(6.0, 10.0)), boundaries)
    return directory
  }

  private fun jingles(): Path = recordings.resolve("jingles")

  private fun pause(): Cut = service.recordings().single().cuts[1]

  @Test
  fun `should save the jingle that ends a break from the recording`() {
    val directory = jingled()
    service.jingle("2026-10-17", 1, JingleReview(true))
    expect(library(jingles()).single().template.toList()).toEqual(timeline(directory).read(sample(6.5), RATE).toList())
  }

  @Test
  fun `should hold the raw audio while it saves a jingle`() {
    jingled()
    service.jingle("2026-10-17", 1, JingleReview(true))
    verify { storage.hold(any<() -> Any?>()) }
  }

  @Test
  fun `should name a saved jingle after its recording and cut`() {
    jingled()
    service.jingle("2026-10-17", 1, JingleReview(true))
    expect(library(jingles()).map { it.name }).toEqual(listOf("2026-10-17-1"))
  }

  @Test
  fun `should offer to save the jingle that ends a break`() {
    jingled()
    expect(pause().jingle).toEqual(CutJingle(0.93, false))
  }

  @Test
  fun `should mark a cut whose jingle is saved`() {
    jingled()
    service.jingle("2026-10-17", 1, JingleReview(true))
    expect(pause().jingle).toEqual(CutJingle(0.93, true))
  }

  @Test
  fun `should mark a cut that matched a jingle saved from another recording`() {
    jingled("2026-10-10-1")
    store(pcmOf(jingles(), "2026-10-10-1"), DoubleArray(RATE))
    expect(pause().jingle).toEqual(CutJingle(0.93, true))
  }

  @Test
  fun `should never write over a saved jingle`() {
    jingled()
    store(pcmOf(jingles(), "2026-10-17-1"), DoubleArray(RATE) { 5.0 })
    service.jingle("2026-10-17", 1, JingleReview(true))
    expect(library(jingles()).single().template.distinct()).toEqual(listOf(5.0))
  }

  @Test
  fun `should forget a saved jingle`() {
    jingled()
    service.jingle("2026-10-17", 1, JingleReview(true))
    service.jingle("2026-10-17", 1, JingleReview(false))
    expect(library(jingles())).toEqual(emptyList())
  }

  @Test
  fun `should find no jingle at a cut that has none`() {
    jingled()
    expect(service.jingle("2026-10-17", 0, JingleReview(true))).toEqual(false)
  }

  @Test
  fun `should find no jingle at a cut the recording does not have`() {
    jingled()
    expect(service.jingle("2026-10-17", 7, JingleReview(true))).toEqual(false)
  }

  @Test
  fun `should find no jingle in a recording without an edit list`() {
    recording("2026-10-17")
    expect(service.jingle("2026-10-17", 1, JingleReview(true))).toEqual(false)
  }

  private fun quiet(): Path {
    val directory = Files.createDirectories(recordings.resolve("2026-10-24"))
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, noise(60.0, listOf(20.0, 40.0)))))
    val status = RecordingStatus(RecordingState.CAPTURED, 1792832100.0, 60.0, listOf(RecordingPart("raw.mp3", 0.0)))
    Files.writeString(directory.resolve(STATUS_FILE), JsonMapperFactory.instance.writeValueAsString(status))
    edited(directory, listOf(KeptSpan(5.0, 60.0)), listOf(Boundary("show starts", 5.0, "digital silence", false)))
    return directory
  }

  private fun manual(): List<ManualCut> =
    JsonMapperFactory.instance.readValue(Files.readString(recordings.resolve("2026-10-24/edit-list.json")), EditList::class.java).manual

  @Test
  fun `should add a cut by hand with its ends at the nearest silences`() {
    quiet()
    service.add("2026-10-24", ManualCut(19.0, 41.0))
    expect(manual()).toEqual(listOf(ManualCut(20.15, 40.15)))
  }

  @Test
  fun `should hold the raw audio while it adds a cut by hand`() {
    quiet()
    service.add("2026-10-24", ManualCut(19.0, 41.0))
    verify { storage.hold(any<() -> Any?>()) }
  }

  @Test
  fun `should refuse a cut by hand that overlaps a cut`() {
    quiet()
    expect { service.add("2026-10-24", ManualCut(3.0, 10.0)) }.toThrow<IllegalArgumentException>()
  }

  @Test
  fun `should drop a cut made by hand`() {
    quiet()
    service.add("2026-10-24", ManualCut(19.0, 41.0))
    service.drop("2026-10-24", 1)
    expect(manual()).toEqual(emptyList())
  }

  @Test
  fun `should not drop a machine cut`() {
    quiet()
    expect(service.drop("2026-10-24", 0)).toEqual(false)
  }

  @Test
  fun `should not drop a cut made by hand that the episode leaves out`() {
    val directory = quiet()
    edited(directory, listOf(KeptSpan(5.0, 20.0), KeptSpan(40.0, 60.0)), manual = listOf(ManualCut(20.0, 40.0)))
    expect { service.drop("2026-10-24", 1) }.toThrow<IllegalArgumentException>()
  }

  @Test
  fun `should show pending decisions in the cuts while the old episode plays`() {
    val directory = Files.createDirectories(recordings.resolve("2026-10-17"))
    writeRecording(directory, listOf(FixturePart("raw.mp3", 0.0, constant(30.0, 0))))
    edited(directory, listOf(KeptSpan(2.0, 28.0)), listOf(Boundary("show starts", 2.0, "digital silence", false)))
    every { reviewService.pending(directory) } returns listOf(KeptSpan(0.0, 28.0))
    val summary = service.recordings().single()
    expect(summary.cuts.first().removed to summary.audible).toEqual(false to listOf(KeptSpan(2.0, 28.0)))
  }

  @Test
  fun `should carry the render's progress and failure`() {
    recording("2026-10-17")
    every { reviewService.progress("2026-10-17") } returns RenderProgress(57, 40)
    every { reviewService.failure("2026-10-17") } returns EpisodeFailure("FFmpeg exited with 1 – õ", "2026-10-18T10:00:00Z")
    val summary = service.recordings().single()
    expect(summary.render to summary.renderFailure?.reason).toEqual(RenderProgress(57, 40) to "FFmpeg exited with 1 – õ")
  }

  private fun edited(
    directory: Path,
    keep: List<KeptSpan> = listOf(KeptSpan(761.5, 4200.0)),
    boundaries: List<Boundary> = listOf(Boundary("show starts", 761.5, "digital silence", false)),
    music: List<KeptSpan> = emptyList(),
    manual: List<ManualCut> = emptyList(),
    songs: List<KeptSpan> = emptyList(),
  ) {
    val edit =
      EditList(
        keep = keep,
        durationSeconds = 3438.5,
        parts = listOf(RecordingPart("raw.mp3", 0.0)),
        boundaries = boundaries,
        hosts = emptyList(),
        outline = OutlineSummary(null, 1, 1, 1),
        chapters = emptyList(),
        reviewed = false,
        renderedAt = "2026-10-17T10:20:00Z",
        music = music,
        manual = manual,
        songs = songs,
      )
    Files.writeString(directory.resolve("edit-list.json"), JsonMapperFactory.instance.writeValueAsString(edit))
  }

  private fun sung(): String {
    val directory = recording("2026-10-17")
    edited(directory, music = listOf(KeptSpan(761.5, 928.0)))
    val segments =
      listOf(
        TranscriptSegment(756.8, 760.9, "Välismääraja paneb kokku Neeme Raud."),
        TranscriptSegment(795.0, 805.2, "Pane ooperist ja tema hüvas puhvetist."),
        TranscriptSegment(863.8, 886.0, "Ja ooperit ja ooperit me armastame ooperit."),
        TranscriptSegment(928.0, 938.0, "Tere, siin Keskpäevatund."),
      )
    Files.writeString(directory.resolve(TRANSCRIPT_FILE), JsonMapperFactory.instance.writeValueAsString(Transcript(segments, emptyList())))
    return directory.fileName.toString()
  }

  @Test
  fun `should give the opening song as one music line`() {
    val lines = service.transcript(sung()).orEmpty()
    expect(lines.map { Triple(it.start, it.end, it.music) }).toEqual(
      listOf(Triple(756.8, 760.9, false), Triple(795.0, 886.0, true), Triple(928.0, 938.0, false)),
    )
  }

  @Test
  fun `should give a song cut out of the show as one music line`() {
    val directory = recording("2026-10-17")
    edited(directory, songs = listOf(KeptSpan(1500.0, 1700.0)))
    val segments =
      listOf(
        TranscriptSegment(1490.0, 1499.0, "Kuulame nüüd natuke muusikat."),
        TranscriptSegment(1510.0, 1520.0, "Let's pretend it's not the end of the world."),
        TranscriptSegment(1600.0, 1610.0, "Kõnnib mööda sust nii, võib-olla oleks meid olnudki."),
        TranscriptSegment(1700.0, 1705.0, "Tere tagasi, räägime raamatukogudest."),
      )
    Files.writeString(directory.resolve(TRANSCRIPT_FILE), JsonMapperFactory.instance.writeValueAsString(Transcript(segments, emptyList())))
    val lines = service.transcript("2026-10-17").orEmpty()
    expect(lines.map { Triple(it.start, it.end, it.music) }).toEqual(
      listOf(Triple(1490.0, 1499.0, false), Triple(1510.0, 1610.0, true), Triple(1700.0, 1705.0, false)),
    )
  }

  @Test
  fun `should delete the directory of a recording`() {
    val directory = recording("2026-10-19-1023-kuku")
    service.delete("2026-10-19-1023-kuku")
    expect(Files.exists(directory)).toEqual(false)
  }

  @Test
  fun `should refuse to delete a recording still on air`() {
    recording("2026-10-19-1023-kuku", RecordingState.RECORDING)
    expect { service.delete("2026-10-19-1023-kuku") }.toThrow<RecordingInProgressException>()
  }

  @Test
  fun `should keep the name of a deleted recording known`() {
    recording("2026-10-19-1023-kuku")
    service.delete("2026-10-19-1023-kuku")
    expect(recorded(recordings)).toContain("2026-10-19-1023-kuku")
  }

  @Test
  fun `should delete a recording that ended longer ago than the retention days`() {
    val directory = recording("2026-10-17-1055-kuku")
    retaining(1, "2026-10-18T12:00:00Z").expire()
    expect(Files.exists(directory)).toEqual(false)
  }

  @Test
  fun `should keep a recording younger than the retention days`() {
    val directory = recording("2026-10-17-1055-kuku")
    retaining(1, "2026-10-18T10:00:00Z").expire()
    expect(Files.exists(directory)).toEqual(true)
  }

  @Test
  fun `should keep every recording when retention is off`() {
    val directory = recording("2026-10-17-1055-kuku")
    retaining(0, "2030-01-01T00:00:00Z").expire()
    expect(Files.exists(directory)).toEqual(true)
  }

  @Test
  fun `should not expire a recording still on air`() {
    val directory = recording("2026-10-17-1055-kuku", RecordingState.RECORDING)
    retaining(1, "2030-01-01T00:00:00Z").expire()
    expect(Files.exists(directory)).toEqual(true)
  }

  @Test
  fun `should expire the other recordings when one cannot be deleted`() {
    val stuck = recording("2026-10-17-1055-sihik")
    val directory = recording("2026-10-17-1055-kuku")
    every { storage.delete(stuck) } throws IllegalStateException("SeaweedFS ei vasta")
    retaining(1, "2030-01-01T00:00:00Z").expire()
    expect(Files.exists(directory)).toEqual(false)
  }

  private fun retaining(
    days: Long,
    now: String,
  ) = archive(RadioProperties(recordings = recordings, retentionDays = days), Clock.fixed(Instant.parse(now), ZoneOffset.UTC))

  private fun archive(
    properties: RadioProperties,
    at: Clock,
  ) = RadioArchiveService(
    reviewService,
    storage,
    progress,
    programmes,
    properties,
    at,
    RadioDigestArchiveService(RadioProperties(recordings = recordings)),
  )

  @Test
  fun `should not delete a digest through the recording endpoint`() {
    writtenDigest(recordings, LocalDate.of(2026, 11, 16), listOf("Ust-Luga"))
    expect(service.delete("week-in-radio-2026-11-16")).toEqual(false)
  }

  @Test
  fun `should answer for a Week in Radio digest by name`() {
    writtenDigest(recordings, LocalDate.of(2026, 11, 16), listOf("Ust-Luga"))
    expect(service.recording("week-in-radio-2026-11-16")?.programme).toEqual("Week in Radio 09.11–15.11.2026")
  }

  @Test
  fun `should name a downloaded digest after its day`() {
    writtenDigest(recordings, LocalDate.of(2026, 11, 16), listOf("Ust-Luga"))
    expect(service.downloadName("week-in-radio-2026-11-16", EPISODE_FILE)).toEqual("Week in Radio 2026-11-16.m4a")
  }

  @Test
  fun `should delete nothing outside the recordings`() {
    expect(service.delete("..")).toEqual(false)
  }

  @Test
  fun `should keep the recording when its stored objects cannot be removed`() {
    val directory = recording("2026-10-19-1023-kuku")
    every { storage.delete(any()) } throws IllegalStateException("MinIO ei vasta")
    runCatching { service.delete("2026-10-19-1023-kuku") }
    expect(Files.exists(directory) to Files.exists(recordings.resolve(DELETED_FILE))).toEqual(true to false)
  }

  @Test
  fun `should take a recording still on air as recording`() {
    recording("2026-10-19-1055-kuku", RecordingState.RECORDING)
    expect(service.takes(1792231500).single().recording).toEqual(true)
  }

  @Test
  fun `should end a take still being recorded at now`() {
    recording("2026-10-19-1055-kuku", RecordingState.RECORDING)
    expect(service.takes(1792231500).single().end).toEqual(1792231500)
  }

  @Test
  fun `should keep the full length of a finished take`() {
    recording("2026-10-17")
    expect(service.takes(1792231500).single().end).toEqual(1792235100)
  }

  @Test
  fun `should keep the slot of a capture in its take`() {
    recording("2026-10-18-1200-keskpaevatund", slot = Slot(1792230930, 1792235070))
    expect(service.takes(1792231500).single().slot).toEqual(Slot(1792230930, 1792235070))
  }

  @Test
  fun `should take the recordings from the newest name to the oldest`() {
    recording("2026-10-17", programmes = shared)
    recording("2026-10-24")
    expect(service.takes(1792231500).map { it.name to it.programme })
      .toEqual(listOf("2026-10-24" to PROGRAMME, "2026-10-17" to "$PROGRAMME, Tarkade klubi"))
  }

  @Test
  fun `should take a recording whose edit list is broken`() {
    Files.writeString(recording("2026-10-17").resolve(EDIT_LIST_FILE), "{\"keep\":")
    expect(service.takes(1792231500)).toHaveSize(1)
  }

  @Test
  fun `should take the other recordings when one has a broken status`() {
    Files.writeString(recording("2026-10-17").resolve(STATUS_FILE), "{")
    recording("2026-10-24")
    expect(service.takes(1792231500).map { it.name }).toEqual(listOf("2026-10-24"))
  }

  @Test
  fun `should give the format of a named recording from its probe`() {
    Files.writeString(recording("2026-10-17").resolve("raw.probe.json"), """{"streams":[{"codec_name":"mp3","bit_rate":"256000"}]}""")
    expect(service.format("2026-10-17")).toEqual(AudioFormat("mp3", 256_000))
  }

  @Test
  fun `should give no format for a recording with a broken probe`() {
    Files.writeString(recording("2026-10-17").resolve("raw.probe.json"), "{")
    expect(service.format("2026-10-17")).toEqual(null)
  }
}
