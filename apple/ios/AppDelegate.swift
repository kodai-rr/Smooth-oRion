import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.backgroundColor = UIColor(red: 7 / 255, green: 19 / 255, blue: 28 / 255, alpha: 1)
        window.rootViewController = HostController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}
