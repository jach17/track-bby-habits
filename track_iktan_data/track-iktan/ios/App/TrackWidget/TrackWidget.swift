import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Acciones (corren en el proceso del widget, sin abrir la app)

struct QuickActionIntent: AppIntent {
    static var title: LocalizedStringResource = "Registrar actividad"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Categoría") var typeId: String
    /** "" = sin opción */
    @Parameter(title: "Opción") var option: String
    @Parameter(title: "Acción") var kind: String

    init() {}

    init(action: QuickAction) {
        typeId = action.typeId
        option = action.option ?? ""
        kind = action.kind.rawValue
    }

    func perform() async throws -> some IntentResult {
        let result = QuickStore.perform(
            typeId: typeId,
            option: option.isEmpty ? nil : option,
            kind: QuickKind(rawValue: kind) ?? .log
        )
        WidgetStatus.set(result.message, ok: result.ok)
        if result.ok, let id = result.entryId { NativePush.entryChanged(id) }
        // Primero se redibuja con el contador nuevo; luego se sube al servidor para avisar a los demás.
        WidgetCenter.shared.reloadAllTimelines()
        await NativePush.flush()
        return .result()
    }
}

struct ReminderDoneIntent: AppIntent {
    static var title: LocalizedStringResource = "Marcar recordatorio como hecho"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Recordatorio") var reminderId: String

    init() {}

    init(reminderId: String) {
        self.reminderId = reminderId
    }

    func perform() async throws -> some IntentResult {
        let before = ReminderStore.all().first { $0.id == reminderId }
        if ReminderStore.markDone(id: reminderId) {
            let name = before?.name ?? "Recordatorio"
            WidgetStatus.set("\(name) ✓ · próxima en \(ReminderStore.interval(before?.intervalMinutes ?? 0))", ok: true)
            NativePush.reminderChanged(reminderId)
        } else {
            WidgetStatus.set("El recordatorio ya no existe", ok: false)
        }
        WidgetCenter.shared.reloadAllTimelines()
        await NativePush.flush()
        return .result()
    }
}

// MARK: - Línea de tiempo

struct TrackEntry: TimelineEntry {
    let date: Date
    let actions: [QuickAction]
    let reminders: [ReminderItem]
    let status: String?
    let statusOk: Bool
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> TrackEntry {
        TrackEntry(date: Date(), actions: [], reminders: [], status: nil, statusOk: true)
    }

    func getSnapshot(in context: Context, completion: @escaping (TrackEntry) -> Void) {
        completion(entry(at: Date()))
    }

    /**
     * Entradas: ahora, cuando se oculta el mensaje tras un toque y cuando vence cada recordatorio visible
     * (pasa de "faltan" a "atrasado"). El conteo de hoy se reinicia a medianoche.
     */
    func getTimeline(in context: Context, completion: @escaping (Timeline<TrackEntry>) -> Void) {
        let now = Date()
        var dates: Set<Date> = [now]
        if let status = WidgetStatus.current(at: now) { dates.insert(status.until) }
        for r in ReminderStore.all().prefix(3) where r.due > now && r.due < now.addingTimeInterval(86_400) {
            dates.insert(r.due)
        }
        let entries = dates.sorted().map { entry(at: $0) }
        let midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86_400))
        completion(Timeline(entries: entries, policy: .after(midnight)))
    }

    private func entry(at date: Date) -> TrackEntry {
        let status = WidgetStatus.current(at: date)
        return TrackEntry(
            date: date,
            actions: QuickStore.actions(),
            reminders: ReminderStore.all(),
            status: status?.message,
            statusOk: status?.ok ?? true
        )
    }
}

// MARK: - Vista (mismos colores que el widget de Android)

private enum Palette {
    static let background = Color(red: 0xF6 / 255, green: 0xF4 / 255, blue: 0xFC / 255)
    static let primary = Color(red: 0x7C / 255, green: 0x6B / 255, blue: 0xD6 / 255)
    static let finish = Color(red: 0xB8 / 255, green: 0xA3 / 255, blue: 0xEA / 255)
    static let done = Color(red: 0x3F / 255, green: 0x9D / 255, blue: 0x8A / 255)
    static let ink = Color(red: 0x2D / 255, green: 0x29 / 255, blue: 0x46 / 255)
    static let muted = Color(red: 0x8A / 255, green: 0x8F / 255, blue: 0xA8 / 255)
    static let overdueText = Color(red: 0xB3 / 255, green: 0x31 / 255, blue: 0x4F / 255)
    static let overdueBg = Color(red: 0xFB / 255, green: 0xE4 / 255, blue: 0xEA / 255)
}

struct TrackWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: TrackEntry

    private var large: Bool { family == .systemLarge }
    private var actions: [QuickAction] { Array(entry.actions.prefix(large ? QuickStore.maxActions : 6)) }
    private var reminders: [ReminderItem] { Array(entry.reminders.prefix(large ? 3 : 1)) }
    private let perRow = 3

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            header
            if entry.actions.isEmpty {
                Spacer()
                Text("Abre la app una vez para cargar tus actividades")
                    .font(.caption)
                    .foregroundStyle(Palette.muted)
                    .frame(maxWidth: .infinity)
                Spacer()
            } else {
                grid
                if !reminders.isEmpty { remindersBlock }
            }
        }
        .containerBackground(Palette.background, for: .widget)
    }

    private var header: some View {
        Group {
            if let status = entry.status {
                Text(status).foregroundStyle(entry.statusOk ? Palette.done : Palette.overdueText)
            } else {
                Text("Registro rápido").foregroundStyle(Palette.primary)
            }
        }
        .font(.caption.weight(.bold))
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }

    private var grid: some View {
        let rows = stride(from: 0, to: actions.count, by: perRow).map { Array(actions[$0..<min($0 + perRow, actions.count)]) }
        return VStack(spacing: 6) {
            ForEach(rows.indices, id: \.self) { i in
                HStack(spacing: 6) {
                    ForEach(rows[i]) { action in button(action) }
                    // Huecos de la última fila para que los botones queden alineados.
                    ForEach(0..<(perRow - rows[i].count), id: \.self) { _ in Color.clear.frame(maxWidth: .infinity) }
                }
            }
        }
    }

    private func button(_ a: QuickAction) -> some View {
        let finish = a.kind == .finish
        let text = finish ? Palette.ink : Color.white
        return Button(intent: QuickActionIntent(action: a)) {
            VStack(spacing: 1) {
                Text(a.label)
                    .font(.system(size: large ? 12 : 11, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                HStack(spacing: 2) {
                    if let sub = a.sub { Text("\(sub) ·") }
                    Text("\(a.todayCount)").bold().font(.system(size: large ? 13 : 12))
                    Text("hoy")
                }
                .font(.system(size: 10))
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            }
            .foregroundStyle(text)
            .padding(.horizontal, 4)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 14).fill(finish ? Palette.finish : Palette.primary))
        }
        .buttonStyle(.plain)
    }

    private var remindersBlock: some View {
        VStack(alignment: .leading, spacing: 4) {
            if large {
                Text("⏰ Recordatorios · toca uno para marcarlo hecho")
                    .font(.system(size: 10))
                    .foregroundStyle(Palette.muted)
            }
            ForEach(reminders) { r in reminderRow(r) }
        }
    }

    private func reminderRow(_ r: ReminderItem) -> some View {
        let overdue = r.due <= entry.date
        return Button(intent: ReminderDoneIntent(reminderId: r.id)) {
            HStack(spacing: 4) {
                Text(r.name).bold().lineLimit(1)
                Text(overdue ? "está atrasado por" : "faltan").lineLimit(1)
                Spacer(minLength: 2)
                // Cuenta regresiva hasta el vencimiento; después cuenta hacia arriba (atraso). Avanza sola.
                Text(r.due, style: .timer)
                    .monospacedDigit()
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: 70, alignment: .trailing)
            }
            .font(.system(size: 11))
            .foregroundStyle(overdue ? Palette.overdueText : Palette.ink)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(RoundedRectangle(cornerRadius: 10).fill(overdue ? Palette.overdueBg : Color.white))
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Widget

struct QuickActionsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "QuickActions", provider: Provider()) { entry in
            TrackWidgetView(entry: entry)
        }
        .configurationDisplayName("Registro rápido")
        .description("Registra alimento, pañal y siestas sin abrir la app")
        .supportedFamilies([.systemMedium, .systemLarge])
    }
}

@main
struct TrackWidgetBundle: WidgetBundle {
    var body: some Widget {
        QuickActionsWidget()
    }
}
