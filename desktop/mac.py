"""What the program needs on macOS beside main.py: files from Finder, menus in Turkish, a window that fits, a quick end."""
import logging
import os
import threading

WORDS = {
    "global.quit": "Çık", "global.ok": "Tamam", "global.cancel": "Vazgeç", "global.saveFile": "Kaydet",
    "cocoa.menu.about": "CADRUN Hakkında", "cocoa.menu.services": "Servisler", "cocoa.menu.view": "Görüntü", "cocoa.menu.edit": "Düzen",
    "cocoa.menu.hide": "CADRUN'u Gizle", "cocoa.menu.hideOthers": "Diğerlerini Gizle", "cocoa.menu.showAll": "Tümünü Göster",
    "cocoa.menu.quit": "CADRUN'dan Çık", "cocoa.menu.fullscreen": "Tam Ekran", "cocoa.menu.cut": "Kes", "cocoa.menu.copy": "Kopyala",
    "cocoa.menu.paste": "Yapıştır", "cocoa.menu.selectAll": "Tümünü Seç",
}
_keep = []  # objects that macOS holds without counting them


def prepare(api, window, started_with, fill, ended):
    """Before the window opens. started_with: the files of the command line, which macOS hands over a second time."""
    import AppKit
    import Foundation
    import objc
    from webview.platforms.cocoa import BrowserView

    BrowserView._append_app_name = lambda self, text: text  # WORDS has the name where Turkish puts it
    twice = {os.path.realpath(p) for p in started_with}

    # A window of WebKit makes macOS fetch Apple's lists of dangerous web sites (proxy.safebrowsing.apple) while the program is open.
    # Here only the program's own page is shown, and nothing leaves the computer; measured with net_audit_unix.sh.
    load = BrowserView.load_url

    def load_url(self, url):
        self.webview.configuration().preferences().setFraudulentWebsiteWarningEnabled_(False)
        load(self, url)

    BrowserView.load_url = load_url

    # double click in Finder, "open with", or a file dropped on the icon; also while the program is open
    def application_openFiles_(self, app, names):
        paths = []
        for n in map(str, names):
            if os.path.realpath(n) in twice:
                twice.discard(os.path.realpath(n))
            else:
                paths.append(n)
        if paths:
            api.arrive(paths)
            # not from here: this thread draws the window, and waiting for the page would stop both
            threading.Thread(target=window.evaluate_js, args=("window.cadrunFiles && window.cadrunFiles()",), daemon=True).start()
        app.replyToOpenOrPrint_(0)  # NSApplicationDelegateReplySuccess

    objc.classAddMethods(BrowserView.AppDelegate, [objc.selector(application_openFiles_, selector=b"application:openFiles:", signature=b"v@:@@")])

    # "Tüm dosyalar" has no endings to allow; for macOS that is None, an empty list is an error
    def onChange_(self, sender):
        self.file_dlg.setAllowedFileTypes_(self.filter[sender.indexOfSelectedItem()][1] or None)

    BrowserView.FileFilterChooser.onChange_ = onChange_

    # leaving with Cmd+Q or by switching the computer off does not come back to main()
    def leave(note):
        ended()
        logging.shutdown()
        os._exit(0)

    centre = Foundation.NSNotificationCenter.defaultCenter()
    _keep.append(centre.addObserverForName_object_queue_usingBlock_(AppKit.NSApplicationWillTerminateNotification, None, None, leave))
    # an analysis or a tool path goes on at full speed while another window is in front
    _keep.append(Foundation.NSProcessInfo.processInfo().beginActivityWithOptions_reason_(Foundation.NSActivityUserInitiatedAllowingIdleSystemSleep, "CADRUN"))

    if fill:
        from PyObjCTools import AppHelper

        def shown():  # the whole screen without the menu bar and the Dock
            AppHelper.callAfter(lambda: window.native.setFrame_display_((window.native.screen() or AppKit.NSScreen.mainScreen()).visibleFrame(), True))

        window.events.shown += shown
