package ee.tenman.portfolio.service.radio

import ch.tutteli.atrium.api.fluent.en_GB.toEndWith
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.JsonMapperFactory
import ee.tenman.portfolio.domain.AiModel
import ee.tenman.portfolio.domain.AiPurpose
import ee.tenman.portfolio.domain.Station
import ee.tenman.portfolio.openrouter.OpenRouterClient
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import org.junit.jupiter.api.Test
import java.time.LocalDate

class RadioDigestModelServiceTest {
  @Test
  fun `should ask the digest purpose with the judge schema`() {
    val client = mockk<OpenRouterClient>()
    every { client.complete(AiPurpose.RADIO_DIGEST, any(), any(), any(), any()) } returns null
    val told = listOf(LocalDate.of(2026, 11, 15) to "Telia koondamised")
    RadioDigestModelService(client, RadioProperties()).judge(DigestShow.WEEK, listOf(ROW), told)
    verify {
      client.complete(
        AiPurpose.RADIO_DIGEST,
        AiModel.GEMINI_4_CARBON,
        match { "at most 30 stories" in it },
        "r1 | Sat 14.11 | Keskpäevatund (Kuku) | 6.5 min | Rünnakud Ust-Lugas | Droonid tabasid sadamat.\n\n" +
          "Told before:\n15.11 Telia koondamised",
        match { it["required"] == listOf("stories") },
      )
    }
  }

  @Test
  fun `should read the stories the judge returns`() {
    val client = mockk<OpenRouterClient>()
    val judgement = Judgement(listOf(STORY))
    every { client.complete(AiPurpose.RADIO_DIGEST, any(), any(), any(), any()) } returns
      JsonMapperFactory.instance.writeValueAsString(judgement)
    expect(RadioDigestModelService(client, RadioProperties()).judge(DigestShow.WEEK, listOf(ROW), emptyList())).toEqual(judgement)
  }

  @Test
  fun `should return no judgement when the answer is not json`() {
    val client = mockk<OpenRouterClient>()
    every { client.complete(AiPurpose.RADIO_DIGEST, any(), any(), any(), any()) } returns "Vabandust, ei saa."
    expect(RadioDigestModelService(client, RadioProperties()).judge(DigestShow.WEEK, listOf(ROW), emptyList())).toEqual(null)
  }

  @Test
  fun `should list the earlier rows apart from the day's news`() {
    val client = mockk<OpenRouterClient>()
    every { client.complete(AiPurpose.RADIO_DIGEST, any(), any(), any(), any()) } returns null
    val earlier = ROW.copy(id = "r2", title = "Telia koondab", summary = "Koondatakse 300 töötajat.", earlier = true)
    RadioDigestModelService(client, RadioProperties())
      .judge(DigestShow.DAY, listOf(earlier, ROW), listOf(LocalDate.of(2026, 11, 15) to "Telia koondamised"))
    verify {
      client.complete(
        AiPurpose.RADIO_DIGEST,
        AiModel.GEMINI_4_CARBON,
        any(),
        "r1 | Sat 14.11 | Keskpäevatund (Kuku) | 6.5 min | Rünnakud Ust-Lugas | Droonid tabasid sadamat.\n\n" +
          "Earlier:\nr2 | Sat 14.11 | Keskpäevatund (Kuku) | 6.5 min | Telia koondab | Koondatakse 300 töötajat.\n\n" +
          "Told before:\n15.11 Telia koondamised",
        any(),
      )
    }
  }

  @Test
  fun `should ask the day judge with the day prompt`() {
    val client = mockk<OpenRouterClient>()
    every { client.complete(AiPurpose.RADIO_DIGEST, any(), any(), any(), any()) } returns null
    RadioDigestModelService(client, RadioProperties()).judge(DigestShow.DAY, listOf(ROW), emptyList())
    verify { client.complete(AiPurpose.RADIO_DIGEST, any(), match { "daily show of at most 25 minutes" in it }, any(), any()) }
  }

  @Test
  fun `should number the lines it sends for a clip`() {
    val client = mockk<OpenRouterClient>()
    every { client.complete(AiPurpose.RADIO_DIGEST, any(), any(), any(), any()) } returns null
    val lines =
      listOf(
        TranscriptLine(600.0, 620.0, "Sõda on lähedal.", emptyList()),
        TranscriptLine(630.5, 650.0, "Öeldi nii.", emptyList()),
      )
    RadioDigestModelService(client, RadioProperties()).clip(STORY, lines)
    verify {
      client.complete(
        AiPurpose.RADIO_DIGEST,
        AiModel.GEMINI_4_CARBON,
        match { "1.5 to 3.5 minutes" in it },
        "Ust-Luga\nSõda jõudis lähedale.\nImportance: 5 of 5\n\n1 | 0:00 | 2 | Sõda on lähedal.\n2 | 0:30 | 2 | Öeldi nii.",
        match { it["required"] == listOf("first", "last") },
      )
    }
  }

  @Test
  fun `should tell each line the furthest line a clip starting on it may end on`() {
    val lines =
      listOf(
        TranscriptLine(600.0, 620.0, "Sõda on lähedal.", emptyList()),
        TranscriptLine(630.5, 650.0, "Öeldi nii.", emptyList()),
        TranscriptLine(700.0, 910.0, "Ust-Luga põleb.", emptyList()),
      )
    expect(asked(STORY.copy(importance = 4), lines))
      .toEndWith("1 | 0:00 | 2 | Sõda on lähedal.\n2 | 0:30 | 3 | Öeldi nii.\n3 | 1:40 | 3 | Ust-Luga põleb.")
  }

  @Test
  fun `should let each line of the most important news reach ten minutes`() {
    val lines =
      listOf(
        TranscriptLine(600.0, 620.0, "Sõda on lähedal.", emptyList()),
        TranscriptLine(630.5, 650.0, "Öeldi nii.", emptyList()),
        TranscriptLine(700.0, 1190.0, "Ust-Luga põleb.", emptyList()),
      )
    expect(asked(STORY, lines)).toEndWith("1 | 0:00 | 3 | Sõda on lähedal.\n2 | 0:30 | 3 | Öeldi nii.\n3 | 1:40 | 3 | Ust-Luga põleb.")
  }

  @Test
  fun `should let a line longer than the ceiling reach at least itself`() {
    val lines =
      listOf(
        TranscriptLine(600.0, 620.0, "Sõda on lähedal.", emptyList()),
        TranscriptLine(630.0, 1000.0, "Öeldi nii.", emptyList()),
      )
    expect(asked(STORY.copy(importance = 4), lines)).toEndWith("2 | 0:30 | 2 | Öeldi nii.")
  }

  @Test
  fun `should read the first and last line of a clip`() {
    val client = mockk<OpenRouterClient>()
    every { client.complete(AiPurpose.RADIO_DIGEST, any(), any(), any(), any()) } returns """{"first":2,"last":5}"""
    expect(RadioDigestModelService(client, RadioProperties()).clip(STORY, emptyList())).toEqual(ClipAnswer(2, 5))
  }

  private fun asked(
    story: JudgedStory,
    lines: List<TranscriptLine>,
  ): String {
    val client = mockk<OpenRouterClient>()
    val user = slot<String>()
    every { client.complete(AiPurpose.RADIO_DIGEST, any(), any(), capture(user), any()) } returns null
    RadioDigestModelService(client, RadioProperties()).clip(story, lines)
    return user.captured
  }

  companion object {
    private val ROW =
      DigestRow(
        "r1",
        "2026-11-14-1200-keskpaevatund",
        "Keskpäevatund",
        Station.KUKU,
        LocalDate.of(2026, 11, 14),
        "Rünnakud Ust-Lugas",
        "Droonid tabasid sadamat.",
        600.0,
        1000.0,
        390.0,
      )
    private val STORY = JudgedStory("Ust-Luga", "Sõda jõudis lähedale.", listOf("r1"), "r1", "news", 5, 4, false, "Julgeolek")
  }
}
