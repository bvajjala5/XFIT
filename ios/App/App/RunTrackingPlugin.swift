import Foundation
import Capacitor
import CoreLocation

@objc(RunTrackingPlugin)
public class RunTrackingPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "RunTrackingPlugin"
    public let jsName = "RunTracking"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateNotification", returnType: CAPPluginReturnPromise)
    ]

    private var locationManager: CLLocationManager?
    private var running = false
    private var points: [[String: Any]] = []
    private let pointsKey = "uttar_run_tracking_points"
    private let runningKey = "uttar_run_tracking_running"

    private func manager() -> CLLocationManager {
        if let m = locationManager { return m }
        let m = CLLocationManager()
        m.delegate = self
        m.desiredAccuracy = kCLLocationAccuracyBest
        m.distanceFilter = 2
        m.activityType = .fitness
        m.pausesLocationUpdatesAutomatically = false
        m.allowsBackgroundLocationUpdates = true
        if #available(iOS 11.0, *) {
            m.showsBackgroundLocationIndicator = true
        }
        locationManager = m
        return m
    }

    @objc public func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.points = []
            self.running = true
            UserDefaults.standard.set(true, forKey: self.runningKey)
            UserDefaults.standard.set("[]", forKey: self.pointsKey)
            let m = self.manager()
            if #available(iOS 14.0, *) {
                let status = m.authorizationStatus
                if status == .notDetermined {
                    m.requestAlwaysAuthorization()
                } else if status == .authorizedWhenInUse {
                    // Upgrade to Always for screen-off/background run tracking.
                    m.requestAlwaysAuthorization()
                }
            } else {
                let status = CLLocationManager.authorizationStatus()
                if status == .notDetermined {
                    m.requestAlwaysAuthorization()
                } else if status == .authorizedWhenInUse {
                    m.requestAlwaysAuthorization()
                }
            }
            m.startUpdatingLocation()
            call.resolve(["ok": true])
        }
    }

    @objc public func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.running = false
            UserDefaults.standard.set(false, forKey: self.runningKey)
            self.locationManager?.stopUpdatingLocation()
            call.resolve(["ok": true])
        }
    }

    @objc public func getState(_ call: CAPPluginCall) {
        let running = UserDefaults.standard.bool(forKey: runningKey)
        let pointsJson = UserDefaults.standard.string(forKey: pointsKey) ?? "[]"
        call.resolve(["running": running, "pointsJson": pointsJson])
    }

    @objc public func clear(_ call: CAPPluginCall) {
        points = []
        UserDefaults.standard.set(false, forKey: runningKey)
        UserDefaults.standard.set("[]", forKey: pointsKey)
        call.resolve(["ok": true])
    }

    @objc public func updateNotification(_ call: CAPPluginCall) {
        // iOS uses Live Activity (handled in JS/native Live Activity plugin), no-op here.
        call.resolve(["ok": true])
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard running else { return }
        for loc in locations {
            var data: JSObject = [
                "lat": loc.coordinate.latitude,
                "lng": loc.coordinate.longitude,
                "accuracy": loc.horizontalAccuracy,
                "altitude": loc.altitude,
                "timestamp": Int(loc.timestamp.timeIntervalSince1970 * 1000)
            ]
            if loc.speed >= 0 { data["speed"] = loc.speed }
            points.append([
                "lat": loc.coordinate.latitude,
                "lng": loc.coordinate.longitude,
                "accuracy": loc.horizontalAccuracy,
                "altitude": loc.altitude,
                "speed": loc.speed >= 0 ? loc.speed : NSNull(),
                "timestamp": Int(loc.timestamp.timeIntervalSince1970 * 1000)
            ])
            if points.count > 5000 { points.removeFirst(points.count - 5000) }
            notifyListeners("locationUpdate", data: data)
        }
        if let jsonData = try? JSONSerialization.data(withJSONObject: points),
           let json = String(data: jsonData, encoding: .utf8) {
            UserDefaults.standard.set(json, forKey: pointsKey)
        }
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        notifyListeners("locationError", data: ["message": error.localizedDescription])
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status: CLAuthorizationStatus
        if #available(iOS 14.0, *) {
            status = manager.authorizationStatus
        } else {
            status = CLLocationManager.authorizationStatus()
        }
        if running && (status == .authorizedAlways || status == .authorizedWhenInUse) {
            manager.startUpdatingLocation()
        }
    }
}
