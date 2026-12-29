"""WebView2 without the errands of its own. It is Edge without the frame: by default it asks Microsoft for experiments and component
updates, looks for a proxy, may report addresses to SmartScreen and sends its crash dumps. CADRUN shows only its own page from this
computer and needs none of it. What is reached with and without these settings is measured with net_audit.py."""
import logging
import os

# One --disable-features only: a second one would replace the first. ElasticOverscroll is what pywebview itself turns off.
ARGS = ("--disable-background-networking", "--disable-component-update", "--no-proxy-server",
        "--disable-features=ElasticOverscroll,msSmartScreenProtection,msOneAuthWAM")


def webview2(args=ARGS, own_crashes=True, reputation=False):
    """To be called before the window is made. pywebview has no setting for these: the window's WebView2 gets an environment of ours."""
    from webview.platforms import edgechromium as edge  # first: it brings .NET, where the next two come from
    import System.Windows.Forms as forms
    from Microsoft.Web.WebView2.Core import CoreWebView2Environment, CoreWebView2EnvironmentOptions
    make, ready = edge.WebView2, edge.EdgeChrome.on_webview_ready

    def environment(view, _):  # pywebview has given it its settings and puts it into the window; it is started right after this
        given = view.CreationProperties
        rest = [a for a in str(given.AdditionalBrowserArguments).split() if not a.startswith("--disable-features=")]
        options = CoreWebView2EnvironmentOptions()
        options.AdditionalBrowserArguments = " ".join((*args, *rest, os.environ.get("CADRUN_TEST_WEBVIEW", "")))
        options.IsCustomCrashReportingEnabled = own_crashes  # a dump holds memory, so perhaps a drawing: it stays on this computer
        task = CoreWebView2Environment.CreateAsync(given.BrowserExecutableFolder, given.UserDataFolder, options)
        while not task.IsCompleted:  # its answer comes through the messages of this thread
            forms.Application.DoEvents()
        view.EnsureCoreWebView2Async(task.Result)

    def quiet_view():
        view = make()
        view.ParentChanged += environment
        return view

    def on_webview_ready(self, sender, args):
        if args.IsSuccess:  # before the first page
            try:
                sender.CoreWebView2.Settings.IsReputationCheckingRequired = reputation
            except Exception:  # a WebView2 too old to have it
                logging.exception("SmartScreen")
        ready(self, sender, args)

    edge.WebView2, edge.EdgeChrome.on_webview_ready = quiet_view, on_webview_ready
