"""WebView2 without its errands. It is Edge without the frame, and by itself asks Microsoft for its settings and for new components,
looks for a proxy on the network, and sends the dump of a crash. CADRUN shows only its own page from this computer and needs none of it.
Measured on Windows with net_audit.py (December 2026, WebView2 158): all of this happens without these settings, nothing with them."""
import logging
import os
import time

# One --disable-features only: a second one would replace the first. ElasticOverscroll is what pywebview itself turns off; msOneAuthWAM
# (asks Microsoft's sign-in about the account of Windows) made no difference in our measurement, others saw it on computers with a work account.
ARGS = ("--disable-background-networking", "--disable-component-update", "--no-proxy-server", "--disable-features=ElasticOverscroll,msOneAuthWAM")


def webview2():
    """To be called before the window is made. pywebview has no setting for these, so its WebView2 is given an environment of ours."""
    from webview.platforms import edgechromium as edge  # first: it brings .NET, where the next two come from
    import System.Windows.Forms as forms
    from Microsoft.Web.WebView2.Core import CoreWebView2Environment, CoreWebView2EnvironmentOptions
    make, ready, done = edge.WebView2, edge.EdgeChrome.on_webview_ready, []

    def environment(view, _):  # pywebview has set the view up and puts it into the window; right after this it starts it
        if done:
            return
        done.append(view)
        try:
            given = view.CreationProperties
            rest = [a for a in str(given.AdditionalBrowserArguments).split() if not a.startswith("--disable-features=")]
            given.AdditionalBrowserArguments = " ".join((*ARGS, *rest, os.environ.get("CADRUN_TEST_WEBVIEW", ""))).strip()  # also if the rest fails
            options = CoreWebView2EnvironmentOptions()
            options.AdditionalBrowserArguments = given.AdditionalBrowserArguments
            options.IsCustomCrashReportingEnabled = True  # a dump holds memory, so perhaps a piece of a drawing: it stays on this computer
            task = CoreWebView2Environment.CreateAsync(given.BrowserExecutableFolder, given.UserDataFolder, options)
            while not task.IsCompleted:  # the answer comes through the messages of this thread
                forms.Application.DoEvents()
                time.sleep(0.002)
            view.EnsureCoreWebView2Async(task.Result)
        except Exception:  # pywebview starts it in its own way, and tells if there is no WebView2 at all
            logging.exception("webview2")

    def quiet_view():
        view = make()
        view.ParentChanged += environment
        return view

    def on_webview_ready(self, sender, args):
        if args.IsSuccess:  # before the first page
            try:
                sender.CoreWebView2.Settings.IsReputationCheckingRequired = False  # SmartScreen
            except Exception:  # a WebView2 too old to have it
                logging.exception("SmartScreen")
            try:  # the part that shows the page fell, the program did not: the window stays empty
                sender.CoreWebView2.ProcessFailed += lambda _, a: logging.error("webview", extra={"what": str(a.ProcessFailedKind)})
            except Exception:
                logging.exception("ProcessFailed")
        ready(self, sender, args)

    edge.WebView2, edge.EdgeChrome.on_webview_ready = quiet_view, on_webview_ready
