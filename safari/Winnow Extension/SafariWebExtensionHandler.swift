import SafariServices

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        // Native messaging bridge placeholder — Winnow runs fully in the web extension.
        context.completeRequest(returningItems: nil, completionHandler: nil)
    }
}
