/* tslint:disable */
/* eslint-disable */
// Generated using typescript-generator (timestamp removed to prevent git churn)

/**
 * Financial instrument data transfer object
 */
export interface InstrumentDto {
    id: number | null;
    symbol: string;
    name: string;
    category: string;
    baseCurrency: string;
    fundCurrency: Currency | null;
    currentPrice: number | null;
    quantity: number | null;
    providerName: string;
    totalInvestment: number | null;
    currentValue: number | null;
    profit: number | null;
    realizedProfit: number | null;
    unrealizedProfit: number | null;
    xirr: number | null;
    platforms: string[];
    priceChangeAmount: number | null;
    priceChangePercent: number | null;
    ter: number | null;
    xirrAnnualReturn: number | null;
    firstTransactionDate: DateAsString | null;
    logoUuid: string | null;
    uuid: string | null;
    logoVersion: number | null;
}

/**
 * Response containing instruments list with portfolio-wide XIRR
 */
export interface InstrumentsResponse {
    instruments: InstrumentDto[];
    portfolioXirr: number | null;
}

export interface TransactionRequestDto {
    id: number | null;
    instrumentId: number;
    transactionType: TransactionType;
    quantity: number;
    price: number;
    transactionDate: DateAsString;
    platform: Platform;
    commission: number;
    currency: string;
}

export interface TransactionResponseDto {
    id: number | null;
    instrumentId: number;
    symbol: string;
    name: string;
    transactionType: TransactionType;
    quantity: number;
    price: number;
    transactionDate: DateAsString;
    platform: Platform;
    realizedProfit: number | null;
    unrealizedProfit: number;
    averageCost: number | null;
    remainingQuantity: number;
    commission: number;
    currency: string;
}

export interface TransactionSummaryDto {
    totalRealizedProfit: number;
    totalUnrealizedProfit: number;
    totalProfit: number;
    netInvested: number;
}

export interface TransactionsWithSummaryDto {
    transactions: TransactionResponseDto[];
    summary: TransactionSummaryDto;
}

export interface PortfolioSummaryDto {
    date: DateAsString;
    totalValue: number;
    xirrAnnualReturn: number;
    realizedProfit: number;
    unrealizedProfit: number;
    totalProfit: number;
    earningsPerDay: number;
    earningsPerMonth: number;
    totalProfitChange24h: number | null;
    totalProfitChange24hPercent: number | null;
}

export interface XirrWindowDto {
    period: string;
    fromDate: DateAsString | null;
    xirr: number | null;
}

export interface XirrWindowsDto {
    windows: XirrWindowDto[];
}

export interface AnnualWindowDto {
    period: string;
    fromDate: DateAsString | null;
    annualReturn: number | null;
}

export interface AnnualWindowsDto {
    windows: AnnualWindowDto[];
}

export interface RangeChangeDto {
    changeAmount: number;
    changePercent: number;
    addedAmount: number;
    openingProfit: number;
}

export interface IntradaySummaryPointDto extends Serializable {
    date: DateAsString;
    totalValue: number;
    xirrAnnualReturn: number;
    totalProfit: number;
    earningsPerMonth: number;
}

export interface BenchmarkHoldingDto {
    holdingName: string;
    percentageOfTotal: number;
    holdingSector: string | null;
    holdingIndustry: string | null;
    holdingCountryCode: string | null;
    holdingCountryName: string | null;
}

export interface BenchmarkPointDto extends Serializable {
    date: DateAsString;
    price: number;
}

export interface EtfHoldingBreakdownDto extends Serializable {
    holdingUuid: string | null;
    holdingTicker: string | null;
    holdingName: string;
    percentageOfTotal: number;
    totalValueEur: number;
    holdingSector: string | null;
    holdingIndustry: string | null;
    holdingCountryCode: string | null;
    holdingCountryName: string | null;
    inEtfs: string;
    numEtfs: number;
    platforms: string;
}

export interface EtfDiagnosticDto {
    instrumentId: number;
    symbol: string;
    providerName: ProviderName;
    currentPrice: number | null;
    etfPositionCount: number;
    latestSnapshotDate: string | null;
    transactionCount: number;
    netQuantity: number;
    hasEtfHoldings: boolean;
    hasActivePosition: boolean;
    platforms: string[];
}

export interface CalculationResult extends Serializable {
    cashFlows: CashFlow[];
    median: number;
    average: number;
}

export interface DiversificationCalculatorRequestDto {
    allocations: AllocationDto[];
}

export interface DiversificationCalculatorResponseDto extends Serializable {
    weightedTer: number;
    weightedAnnualReturn: number;
    totalUniqueHoldings: number;
    holdings: DiversificationHoldingDto[];
    sectors: DiversificationSectorDto[];
    industries: DiversificationIndustryDto[];
    countries: DiversificationCountryDto[];
    concentration: ConcentrationDto;
}

export interface DiversificationHoldingSearchRequestDto {
    allocations: AllocationDto[];
    query: string;
    page: number;
}

export interface EtfDetailDto extends Serializable {
    instrumentId: number;
    symbol: string;
    name: string;
    allocation: number;
    ter: number | null;
    annualReturn: number | null;
    currentPrice: number | null;
    fundCurrency: Currency | null;
}

export interface FundReportDto {
    asOfDate: DateAsString;
    funds: FundWeightDto[];
}

export interface CollectionStatusDto {
    key: string;
    provider: string;
    operation: string;
    job: string;
    status: CollectionStatus;
    expected: number;
    fetched: number;
    persisted: number;
    failed: number;
    failedItems: string[];
    items: CollectionItemStatusDto[];
    consecutiveEmptyRuns: number;
    durationSeconds: number;
    lastAttempt: DateAsString | null;
    lastCompletion: DateAsString | null;
    lastFullSuccess: DateAsString | null;
    deadline: DateAsString | null;
    breakerOpen: boolean;
    error: string | null;
}

export interface CollectionItemStatusDto {
    symbol: string;
    lastSuccess: DateAsString | null;
    failed: boolean;
    error: string | null;
}

export interface UserPreferenceDto {
    owner: string;
    theme: Theme;
    settings: { [P in SettingName]?: any };
}

export interface PlatformDto {
    name: string;
    displayName: string;
}

export interface EnumsResponse {
    platforms: PlatformDto[];
    providers: string[];
    transactionTypes: string[];
    categories: string[];
    currencies: string[];
}

export interface PoffCatalogueResponse {
    syncedAt: DateAsString;
    films: PoffFilm[];
}

export interface RecordingSummary {
    name: string;
    programme: string;
    status: RecordingStatus;
    sizeBytes: number;
    transcribed: boolean;
    speech: ModelVersion | null;
    sounds: ModelVersion | null;
    editList: EditList | null;
    failure: EpisodeFailure | null;
    episodeBytes: number | null;
    cuts: Cut[];
    timeline: TimelineEntry[];
    audible: KeptSpan[];
    format: AudioFormat | null;
    programmeCuts: ProgrammeCuts[];
    render: RenderProgress | null;
    renderFailure: EpisodeFailure | null;
    uncut: boolean;
    stations: Station[];
    shows: string[];
    cutState: CutState;
    drops: number;
    transcriptState: TranscriptState;
    topics: TimelineEntry[];
    span: Slot;
}

export interface TranscriptLine {
    start: number;
    end: number;
    text: string;
    words: TranscriptWord[];
    split: Cut | null;
    music: boolean;
}

export interface TranscriptSection {
    start: number;
    end: number;
    title: string;
    cut: number | null;
    episodeStart: number | null;
    lines: TranscriptLine[];
    source: SectionSource | null;
}

export interface RadioDigest {
    show: DigestShow;
    recording: RecordingSummary;
    stories: DigestStory[];
}

export interface DigestBuild {
    show: DigestShow;
    date: DateAsString;
    step: DigestStep | null;
    titles: string[];
    done: number;
    percent: number;
    secondsLeft: number;
    failure: DigestFailure | null;
    title: string;
}

export interface CutReview {
    removed: number[];
}

export interface JingleReview {
    saved: boolean;
}

export interface ManualCut {
    start: number;
    end: number;
}

export interface CutContext {
    before: TranscriptLine | null;
    after: TranscriptLine | null;
}

export interface RadioProgrammeDto {
    id: number;
    name: string;
    description: string | null;
    recordEvery: boolean;
    uncut: boolean;
    slots: AirSlot[];
    recordings: number;
    station: Station;
}

export interface ProgrammeChoice {
    recordEvery: boolean;
    uncut: boolean;
}

export interface RadioStation {
    station: Station;
    onAir: StationAiring | null;
    next: StationAiring | null;
    capture: Capture | null;
    freeBytes: number | null;
    hours: number | null;
    recorder: RecorderState;
    last: LastRecording | null;
    format: AudioFormat | null;
}

export interface RadioDay {
    date: DateAsString;
    today: DateAsString;
    days: DateAsString[];
    from: number;
    until: number;
    ticks: DayTick[];
    now: number;
    recorded: RecordedSpan[];
    seconds: number;
    planned: PlannedSpan[];
    plannedSeconds: number;
    day: DayBlock[];
    night: DayBlock[];
}

export interface AiringChoice {
    record: boolean;
}

export interface RadioPositionDto {
    seconds: number;
}

export interface RadioSpot {
    x: number;
    y: number;
}

export interface RadioRate {
    rate: number;
}

export interface RadioPlayerChoice {
    recording: string | null;
    station: Station | null;
}

export interface RadioPlayerDto {
    recording: RecordingSummary | null;
    station: Station | null;
    spot: RadioSpot | null;
    rate: number | null;
}

export interface RadioSearch {
    topics: TopicHit[];
    moreTopics: number;
    groups: LineGroup[];
    lines: number;
    recordings: number;
    partial: boolean;
    suggestions: string[];
    next: string | null;
    searchable: boolean;
}

export interface CutChoice {
    programme: string;
}

export interface Serializable {
}

export interface CashFlow extends Serializable {
    amount: number;
    date: DateAsString;
}

export interface AllocationDto {
    instrumentId: number;
    percentage: number;
}

export interface DiversificationHoldingDto extends Serializable {
    name: string;
    ticker: string | null;
    percentage: number;
    inEtfs: string;
}

export interface DiversificationSectorDto extends Serializable {
    sector: string;
    percentage: number;
}

export interface DiversificationIndustryDto extends Serializable {
    industry: string;
    percentage: number;
}

export interface DiversificationCountryDto extends Serializable {
    countryCode: string | null;
    countryName: string;
    percentage: number;
}

export interface ConcentrationDto extends Serializable {
    top10Percentage: number;
    largestPosition: LargestPositionDto | null;
}

export interface FundWeightDto {
    isin: string;
    name: string;
    weight: number;
}

export interface PoffFilm {
    id: number;
    slug: string;
    title: string;
    englishTitle: string;
    originalTitle: string | null;
    premiere: string | null;
    directors: string[];
    countries: string[];
    year: number | null;
    minutes: number | null;
    programmes: string[];
    genres: string[];
    subjects: string[];
    moods: string[];
    synopsis: string[];
    languages: string[];
    subtitles: string[];
    credits: PoffCredit[];
    stills: string[];
    trailer: string | null;
    screenings: PoffScreening[];
    imdb: ImdbRating | null;
    poster: string | null;
}

export interface RecordingStatus {
    state: RecordingState;
    startedAt: number;
    seconds: number;
    parts: RecordingPart[];
    programmes: string[];
    lostSeconds: number;
    slot: Slot | null;
    station: Station;
}

export interface ModelVersion {
    model: string;
    revision: string;
    label: string;
}

export interface EditList {
    keep: KeptSpan[];
    durationSeconds: number;
    parts: RecordingPart[];
    boundaries: Boundary[];
    hosts: string[];
    outline: OutlineSummary;
    chapters: EpisodeChapter[];
    reviewed: boolean;
    renderedAt: string;
    topics: EpisodeChapter[];
    music: KeptSpan[];
    manual: ManualCut[];
    songs: KeptSpan[];
}

export interface EpisodeFailure {
    reason: string;
    failedAt: string;
}

export interface Cut {
    kind: CutKind;
    title: string;
    start: number;
    end: number;
    methods: BoundaryMethod[];
    review: boolean;
    removed: boolean;
    jingle: CutJingle | null;
}

export interface TimelineEntry {
    start: number;
    end: number;
    title: string | null;
    cut: boolean;
    label: string | null;
    summary: string | null;
}

export interface KeptSpan {
    start: number;
    end: number;
}

export interface AudioFormat {
    codec: string;
    bitRate: number;
}

export interface ProgrammeCuts {
    name: string;
    state: ProgrammeCutState;
    progress: CutProgress | null;
    transcript: TranscriptProgress | null;
    after: string | null;
}

export interface RenderProgress {
    percent: number;
    secondsLeft: number;
}

export interface Slot {
    start: number;
    end: number;
}

export interface TranscriptWord {
    start: number;
    end: number;
    word: string;
}

export interface SectionSource {
    recording: string;
    programme: string;
    station: Station;
    day: DateAsString;
    at: number;
    also: DigestMention[];
}

export interface DigestStory {
    title: string;
    summary: string;
    start: number;
    end: number;
    importance: number;
    interest: number;
    score: number;
    kind: string;
    reason: string;
    source: SectionSource;
}

export interface DigestFailure {
    reason: string;
    tries: number;
    attempts: number;
    nextTry: string | null;
}

export interface AirSlot {
    days: DayOfWeek[];
    start: DateAsString;
    end: DateAsString;
}

export interface StationAiring {
    name: string;
    start: number;
    end: number;
    recorded: boolean;
}

export interface Capture {
    name: string;
    programmes: string[];
    start: number;
    end: number;
    slot: Slot;
}

export interface LastRecording {
    programme: string;
    end: number;
}

export interface DayTick {
    at: number;
    midnight: boolean;
}

export interface RecordedSpan {
    name: string;
    programme: string;
    start: number;
    end: number;
    recording: boolean;
    station: Station;
}

export interface PlannedSpan {
    programme: string;
    start: number;
    end: number;
    station: Station;
}

export interface DayBlock {
    missed: boolean;
    airings: DayAiring[];
}

export interface TopicHit {
    name: string;
    programme: string;
    startedAt: number;
    start: number;
    title: TextPart[];
    summary: TextPart[];
    station: Station;
}

export interface LineGroup {
    name: string;
    programme: string;
    startedAt: number;
    lines: LineHit[];
    more: number;
    station: Station;
}

export interface LargestPositionDto extends Serializable {
    name: string;
    percentage: number;
}

export interface PoffCredit {
    role: string;
    names: string[];
}

export interface PoffScreening {
    id: number;
    start: DateAsString;
    end: DateAsString;
    cinema: string;
    city: string;
    hall: string;
    code: string | null;
    qa: boolean;
    qaMinutes: number | null;
    guests: string | null;
    ticket: number | null;
    soldOut: boolean;
}

export interface ImdbRating {
    id: string;
    rating: number | null;
    votes: number | null;
}

export interface RecordingPart {
    file: string;
    offsetSeconds: number;
    sha256: string | null;
    durationSeconds: number | null;
}

export interface Boundary {
    boundary: string;
    seconds: number;
    method: string;
    review: boolean;
    jingle: JingleMatch | null;
    programme: string | null;
}

export interface OutlineSummary {
    model: string | null;
    reads: number;
    matched: number;
    voters: number;
}

export interface EpisodeChapter {
    start: number;
    title: string;
    label: string | null;
    summary: string | null;
}

export interface CutJingle {
    r: number;
    saved: boolean;
}

export interface CutProgress {
    step: CutStep;
    read: number | null;
    percent: number;
    secondsLeft: number;
    stepSecondsLeft: number;
}

export interface TranscriptProgress {
    writtenSeconds: number;
    totalSeconds: number;
    percent: number;
    secondsLeft: number;
}

export interface DigestMention {
    programme: string;
    station: Station;
    day: DateAsString;
}

export interface DayAiring {
    id: number;
    name: string;
    episode: string | null;
    start: number;
    end: number;
    state: AiringState;
    once: boolean;
    repeat: boolean;
    original: OriginalAiring | null;
    recording: AiringRecording | null;
    station: Station;
}

export interface TextPart {
    text: string;
    mark: boolean;
}

export interface LineHit {
    start: number;
    kept: boolean;
    text: TextPart[];
}

export interface JingleMatch {
    start: number;
    r: number;
    saved: string | null;
}

export interface OriginalAiring {
    start: number;
    state: AiringState;
    recording: AiringRecording | null;
}

export interface AiringRecording {
    name: string;
    programme: string;
    start: number;
    end: number;
    from: number;
    to: number;
}

type DateAsString = string;

export enum CollectionStatus {
    OK = "OK",
    DISABLED = "DISABLED",
    BREAKER_OPEN = "BREAKER_OPEN",
    RUNNING = "RUNNING",
    OVERDUE = "OVERDUE",
    PARTIAL_FAILURE = "PARTIAL_FAILURE",
}

export enum SettingName {
    SUMMARY_PLATFORMS = "SUMMARY_PLATFORMS",
    SUMMARY_INTERVAL = "SUMMARY_INTERVAL",
    SUMMARY_CHART_RANGE = "SUMMARY_CHART_RANGE",
    SUMMARY_BENCHMARKS = "SUMMARY_BENCHMARKS",
    SUMMARY_HIDDEN_SERIES = "SUMMARY_HIDDEN_SERIES",
    TRANSACTION_PLATFORMS = "TRANSACTION_PLATFORMS",
    TRANSACTION_QUICK_DATE = "TRANSACTION_QUICK_DATE",
    TRANSACTION_FROM_DATE = "TRANSACTION_FROM_DATE",
    TRANSACTION_UNTIL_DATE = "TRANSACTION_UNTIL_DATE",
    INSTRUMENT_PLATFORMS = "INSTRUMENT_PLATFORMS",
    INSTRUMENT_ACTIVE_ONLY = "INSTRUMENT_ACTIVE_ONLY",
    PRICE_CHANGE_PERIOD = "PRICE_CHANGE_PERIOD",
    ETF_FUNDS = "ETF_FUNDS",
    ETF_PLATFORMS = "ETF_PLATFORMS",
    ETF_BREAKDOWN_TAB = "ETF_BREAKDOWN_TAB",
    ETF_BREAKDOWN_VIEW = "ETF_BREAKDOWN_VIEW",
    DIVERSIFICATION_BREAKDOWN_TAB = "DIVERSIFICATION_BREAKDOWN_TAB",
    DIVERSIFICATION_BREAKDOWN_VIEW = "DIVERSIFICATION_BREAKDOWN_VIEW",
    BENCHMARK_COMPARE = "BENCHMARK_COMPARE",
    CALCULATOR = "CALCULATOR",
    POFF_CITY = "POFF_CITY",
}

export enum Currency {
    EUR = "EUR",
    USD = "USD",
    GBP = "GBP",
    CHF = "CHF",
    JPY = "JPY",
    CAD = "CAD",
    AUD = "AUD",
    SEK = "SEK",
    NOK = "NOK",
    DKK = "DKK",
    HKD = "HKD",
    SGD = "SGD",
}

export enum Platform {
    AVIVA = "AVIVA",
    COINBASE = "COINBASE",
    IBKR = "IBKR",
    LHV = "LHV",
    LIGHTYEAR = "LIGHTYEAR",
    LIGHTYEAR_BUSINESS = "LIGHTYEAR_BUSINESS",
    REVOLUT_X = "REVOLUT_X",
    SWEDBANK = "SWEDBANK",
    TRADING212 = "TRADING212",
    TREZOR = "TREZOR",
    TULEVA = "TULEVA",
    UNKNOWN = "UNKNOWN",
}

export enum ProviderName {
    BINANCE = "BINANCE",
    FT = "FT",
    LIGHTYEAR = "LIGHTYEAR",
    MANUAL = "MANUAL",
    SYNTHETIC = "SYNTHETIC",
    TRADING212 = "TRADING212",
    TULEVA = "TULEVA",
}

export enum TransactionType {
    BUY = "BUY",
    SELL = "SELL",
}

export enum BenchmarkIndex {
    SP500 = "SP500",
    VWCE = "VWCE",
}

export enum TimeRange {
    ONE_DAY = "1D",
    TWO_DAYS = "2D",
    THREE_DAYS = "3D",
    FOUR_DAYS = "4D",
    FIVE_DAYS = "5D",
    SIX_DAYS = "6D",
    ONE_WEEK = "1W",
    TWO_WEEKS = "2W",
    THREE_WEEKS = "3W",
    FOUR_WEEKS = "4W",
    FIVE_WEEKS = "5W",
    SIX_WEEKS = "6W",
    ONE_MONTH = "1M",
    TWO_MONTHS = "2M",
    THREE_MONTHS = "3M",
    FOUR_MONTHS = "4M",
    FIVE_MONTHS = "5M",
    SIX_MONTHS = "6M",
    YTD = "YTD",
    ONE_YEAR = "1Y",
    TWO_YEARS = "2Y",
    THREE_YEARS = "3Y",
    FOUR_YEARS = "4Y",
    FIVE_YEARS = "5Y",
    SIX_YEARS = "6Y",
    MAX = "MAX",
}

export enum LiveUpdate {
    PRICES = "PRICES",
    SUMMARY = "SUMMARY",
    RADIO = "RADIO",
    DIGEST = "DIGEST",
}

export enum Theme {
    AUTO = "AUTO",
    LIGHT = "LIGHT",
    DARK = "DARK",
}

export enum Station {
    KUKU = "KUKU",
    ARIPAEV = "ARIPAEV",
    ELMAR = "ELMAR",
    SKYPLUS = "SKYPLUS",
    RAADIO2 = "RAADIO2",
    VIKERRAADIO = "VIKERRAADIO",
}

export enum CutState {
    NONE = "NONE",
    FAILED = "FAILED",
    SUGGESTED = "SUGGESTED",
    REVIEWED = "REVIEWED",
}

export enum TranscriptState {
    NONE = "NONE",
    RECORDING = "RECORDING",
    TRANSCRIBED = "TRANSCRIBED",
}

export enum DigestShow {
    DAY = "DAY",
    WEEK = "WEEK",
}

export enum DigestStep {
    STORIES = "STORIES",
    CLIPS = "CLIPS",
    CUTTING = "CUTTING",
    MIXING = "MIXING",
}

export enum RecorderState {
    WAITING = "WAITING",
    RECORDING = "RECORDING",
    OFF = "OFF",
}

export enum RecordingState {
    RECORDING = "recording",
    CAPTURED = "captured",
    PARTIAL = "partial",
    FAILED = "failed",
}

export enum CutKind {
    BEFORE = "BEFORE",
    BREAK = "BREAK",
    BETWEEN = "BETWEEN",
    AFTER = "AFTER",
    MANUAL = "MANUAL",
    MUSIC = "MUSIC",
}

export enum BoundaryMethod {
    DIGITAL_SILENCE = "DIGITAL_SILENCE",
    STATION_JINGLE = "STATION_JINGLE",
    LEVEL_DIP = "LEVEL_DIP",
    TRANSCRIPT_ONLY = "TRANSCRIPT_ONLY",
    MANUAL = "MANUAL",
    SOUND = "SOUND",
    REPEATED_AUDIO = "REPEATED_AUDIO",
}

export enum ProgrammeCutState {
    FOUND = "FOUND",
    FINDING = "FINDING",
    QUEUED = "QUEUED",
    WAITING = "WAITING",
    FAILED = "FAILED",
    NONE = "NONE",
}

export enum DayOfWeek {
    MONDAY = "MONDAY",
    TUESDAY = "TUESDAY",
    WEDNESDAY = "WEDNESDAY",
    THURSDAY = "THURSDAY",
    FRIDAY = "FRIDAY",
    SATURDAY = "SATURDAY",
    SUNDAY = "SUNDAY",
}

export enum CutStep {
    DECODE = "DECODE",
    SILENCE = "SILENCE",
    READ = "READ",
    BOUNDARIES = "BOUNDARIES",
    RENDER = "RENDER",
}

export enum AiringState {
    RECORDED = "RECORDED",
    PARTIAL = "PARTIAL",
    RECORDING = "RECORDING",
    ON_AIR = "ON_AIR",
    PLANNED = "PLANNED",
    ARCHIVED = "ARCHIVED",
    OPEN = "OPEN",
    MISSED = "MISSED",
}
