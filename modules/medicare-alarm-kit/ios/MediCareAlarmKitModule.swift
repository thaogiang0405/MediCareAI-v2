import ExpoModulesCore
import Foundation
import SwiftUI
import AlarmKit

// AlarmKit is linked only on iOS 26+. The app retains iOS 16.4 deployment
// compatibility; old devices continue to use expo-notifications.
// Keep this module intentionally stop-only until a real Live Activity for
// system-managed snooze is implemented. Stopping does NOT confirm medicine.
@available(iOS 26.0, *)
private struct MediCareMedicationMetadata: AlarmMetadata {}

public class MediCareAlarmKitModule: Module {
  private let storeKey = "medicare.ai.v2.owned-alarmkit.v1"

  private func getStored() -> [String: Double] {
    UserDefaults.standard.dictionary(forKey: storeKey) as? [String: Double] ?? [:]
  }

  private func putStored(_ data: [String: Double]) {
    UserDefaults.standard.set(data, forKey: storeKey)
  }

  public func definition() -> ModuleDefinition {
    Name("MediCareAlarmKit")

    Function("isSupported") { () -> Bool in
      if #available(iOS 26.0, *) { return true }
      return false
    }

    AsyncFunction("authorizationStatus") { () -> String in
      if #available(iOS 26.0, *) {
        switch AlarmManager.shared.authorizationState {
        case .authorized: return "authorized"
        case .denied: return "denied"
        case .notDetermined: return "notDetermined"
        @unknown default: return "notDetermined"
        }
      }
      return "unsupported"
    }

    AsyncFunction("requestAuthorization") { () async throws -> String in
      if #available(iOS 26.0, *) {
        let status = try await AlarmManager.shared.requestAuthorization()
        switch status {
        case .authorized: return "authorized"
        case .denied: return "denied"
        case .notDetermined: return "notDetermined"
        @unknown default: return "notDetermined"
        }
      }
      return "unsupported"
    }

    // The JS layer derives one stable UUID per authenticated UID + scheduled
    // dose ID. We store only IDs and timestamps, no medication/health names.
    Function("managedAlarms") { () -> [[String: Any]] in
      return self.getStored().map { (id, at) in
        ["id": id, "at": at] as [String: Any]
      }
    }

    AsyncFunction("scheduleAlarm") { (id: String, atMs: Double, title: String) async throws -> Bool in
      guard #available(iOS 26.0, *),
            let uuid = UUID(uuidString: id),
            atMs.isFinite, atMs > (Date().timeIntervalSince1970 * 1000.0) + 2000,
            title.count > 0, title.count <= 80 else { return false }

      let stopButton = AlarmButton(
        text: "Dừng chuông",
        textColor: .white,
        systemImageName: "stop.circle"
      )
      let alert = AlarmPresentation.Alert(
        title: LocalizedStringResource(stringLiteral: title),
        stopButton: stopButton
      )
      let attributes = AlarmAttributes<MediCareMedicationMetadata>(
        presentation: AlarmPresentation(alert: alert),
        metadata: MediCareMedicationMetadata(),
        tintColor: Color(red: 0.08, green: 0.50, blue: 0.54)
      )
      let config = AlarmManager.AlarmConfiguration<MediCareMedicationMetadata>(
        countdownDuration: nil,
        schedule: .fixed(Date(timeIntervalSince1970: atMs / 1000.0)),
        attributes: attributes,
        sound: .default
      )
      try await AlarmManager.shared.schedule(id: uuid, configuration: config)

      var entries = self.getStored()
      entries[id] = atMs
      self.putStored(entries)
      return true
    }

    AsyncFunction("cancelAlarm") { (id: String) throws -> Bool in
      guard #available(iOS 26.0, *), let uuid = UUID(uuidString: id) else {
        return false
      }
      // AlarmKit alone owns system alarm state. Do not change Firebase intake.
      try AlarmManager.shared.cancel(id: uuid)
      var entries = self.getStored()
      entries.removeValue(forKey: id)
      self.putStored(entries)
      return true
    }
  }
}
