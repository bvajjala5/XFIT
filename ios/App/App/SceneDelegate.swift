import UIKit
import Capacitor
import GoogleSignIn

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = MainViewController()
        window.makeKeyAndVisible()
        self.window = window

        // Cold-start deep links / universal links.
        for context in connectionOptions.urlContexts {
            if GIDSignIn.sharedInstance.handle(context.url) { continue }
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url)
        }
        if let userActivity = connectionOptions.userActivities.first, userActivity.webpageURL != nil {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity) { _ in }
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            if GIDSignIn.sharedInstance.handle(context.url) { continue }
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url)
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity) { _ in }
    }
}
