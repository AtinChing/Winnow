import SwiftUI
import SafariServices

struct ContentView: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Winnow")
                .font(.largeTitle.weight(.semibold))
            Text("Private on-device live chat filtering for Safari.")
                .foregroundStyle(.secondary)

            Text("Enable the extension in Safari Settings → Extensions, then grant access for the sites you want to filter. Use the toolbar popup to turn filtering on for the current site.")
                .font(.body)

            Button("Open Safari Extension Settings") {
                SFSafariApplication.showPreferencesForExtension(withIdentifier: "com.winnow.app.extension") { error in
                    if let error {
                        print("Could not open Safari preferences: \(error)")
                    }
                }
            }
            .keyboardShortcut(.defaultAction)

            Spacer()
        }
        .padding(28)
        .frame(minWidth: 420, minHeight: 260)
    }
}
