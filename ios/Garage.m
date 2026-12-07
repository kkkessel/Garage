#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

static NSString *const GarageChannel = @"garage";
static NSUInteger const GarageMaxBytes = 8 * 1024 * 1024;

@interface GarageController : UIViewController <WKScriptMessageHandlerWithReply, WKNavigationDelegate>
@property(nonatomic, strong) WKWebView *webView;
@property(nonatomic, strong) NSURL *resourceURL;
@property(nonatomic, strong) NSURL *storeURL;
@end

@implementation GarageController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = [UIColor systemBackgroundColor];
    self.resourceURL = [[NSBundle mainBundle] URLForResource:@"GarageWeb" withExtension:@"html"];
    NSFileManager *files = [NSFileManager defaultManager];
    NSURL *directory = [[files URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask] firstObject];
    self.storeURL = [directory URLByAppendingPathComponent:@"Garage.json"];

    WKWebViewConfiguration *configuration = [[WKWebViewConfiguration alloc] init];
    [configuration.userContentController addScriptMessageHandlerWithReply:self
                                                              contentWorld:[WKContentWorld pageWorld]
                                                                      name:GarageChannel];
    WKWebView *webView = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:configuration];
    webView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    webView.navigationDelegate = self;
    webView.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    webView.scrollView.bounces = NO;
    webView.scrollView.keyboardDismissMode = UIScrollViewKeyboardDismissModeOnDrag;
    webView.opaque = NO;
    webView.backgroundColor = [UIColor clearColor];
    self.webView = webView;
    [self.view addSubview:webView];

    [self loadGarage];
}

- (NSString *)storedText {
    if (![[NSFileManager defaultManager] fileExistsAtPath:self.storeURL.path]) return nil;
    // An unreadable file is passed through as invalid so the UI can offer recovery.
    return [NSString stringWithContentsOfURL:self.storeURL encoding:NSUTF8StringEncoding error:NULL] ?: @"";
}

- (void)loadGarage {
    if (!self.resourceURL) return;
    NSString *saved = [self storedText];
    id jsonValue = saved ?: [NSNull null];
    NSData *value = [NSJSONSerialization dataWithJSONObject:@[jsonValue] options:0 error:NULL];
    NSString *literal = [[NSString alloc] initWithData:value encoding:NSUTF8StringEncoding];
    NSString *source = [NSString stringWithFormat:@"window.__garageInitial = (%@)[0];", literal ?: @"[null]"];
    WKUserScript *script = [[WKUserScript alloc] initWithSource:source
                                                injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                                             forMainFrameOnly:YES];
    WKUserContentController *controller = self.webView.configuration.userContentController;
    [controller removeAllUserScripts];
    [controller addUserScript:script];
    [self.webView loadFileURL:self.resourceURL allowingReadAccessToURL:self.resourceURL];
}

- (void)viewSafeAreaInsetsDidChange {
    [super viewSafeAreaInsetsDidChange];
    [self syncInsets];
}

- (void)syncInsets {
    UIEdgeInsets insets = self.view.safeAreaInsets;
    NSString *script = [NSString stringWithFormat:
        @"document.documentElement.style.setProperty('--native-safe-top','%.2fpx');"
        @"document.documentElement.style.setProperty('--native-safe-bottom','%.2fpx');",
        insets.top, insets.bottom];
    [self.webView evaluateJavaScript:script completionHandler:nil];
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    [self syncInsets];
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    [self loadGarage];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
                 decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = action.request.URL;
    BOOL isGarage = url.isFileURL && [url.path isEqualToString:self.resourceURL.path];
    decisionHandler(isGarage ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

- (void)applyTheme:(NSString *)theme {
    UIUserInterfaceStyle style = UIUserInterfaceStyleUnspecified;
    if ([theme isEqualToString:@"light"]) style = UIUserInterfaceStyleLight;
    if ([theme isEqualToString:@"dark"]) style = UIUserInterfaceStyleDark;
    self.overrideUserInterfaceStyle = style;
    self.view.window.overrideUserInterfaceStyle = style;
    [self setNeedsStatusBarAppearanceUpdate];
}

- (BOOL)saveText:(NSString *)text {
    if (![text isKindOfClass:[NSString class]]) return NO;
    NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding];
    if (data.length == 0 || data.length > GarageMaxBytes) return NO;
    NSFileManager *files = [NSFileManager defaultManager];
    BOOL ready = [files createDirectoryAtURL:[self.storeURL URLByDeletingLastPathComponent]
                 withIntermediateDirectories:YES attributes:nil error:NULL];
    return ready && [data writeToURL:self.storeURL options:NSDataWritingAtomic error:NULL];
}

- (BOOL)shareBackup:(NSDictionary *)arguments {
    if (self.presentedViewController || ![arguments isKindOfClass:[NSDictionary class]]) return NO;
    NSString *name = arguments[@"name"];
    NSString *contents = arguments[@"contents"];
    if (![name isKindOfClass:[NSString class]] || ![contents isKindOfClass:[NSString class]]
        || ![name isEqualToString:name.lastPathComponent] || ![name hasPrefix:@"Garage-"]
        || ![name hasSuffix:@".json"] || name.length > 64) return NO;
    NSData *data = [contents dataUsingEncoding:NSUTF8StringEncoding];
    if (data.length == 0 || data.length > GarageMaxBytes) return NO;
    NSFileManager *files = [NSFileManager defaultManager];
    NSURL *folder = [[files temporaryDirectory] URLByAppendingPathComponent:[[NSUUID UUID] UUIDString]];
    if (![files createDirectoryAtURL:folder withIntermediateDirectories:YES attributes:nil error:NULL]) return NO;
    NSURL *file = [folder URLByAppendingPathComponent:name];
    if (![data writeToURL:file options:NSDataWritingAtomic error:NULL]) {
        [files removeItemAtURL:folder error:NULL];
        return NO;
    }

    UIActivityViewController *share = [[UIActivityViewController alloc] initWithActivityItems:@[file]
                                                                       applicationActivities:nil];
    share.popoverPresentationController.sourceView = self.view;
    share.popoverPresentationController.sourceRect = self.view.bounds;
    share.completionWithItemsHandler = ^(UIActivityType activity, BOOL completed, NSArray *items, NSError *error) {
        [files removeItemAtURL:folder error:NULL];
    };
    [self presentViewController:share animated:YES completion:nil];
    return YES;
}

- (void)userContentController:(WKUserContentController *)controller
       didReceiveScriptMessage:(WKScriptMessage *)message
                  replyHandler:(void (^)(id reply, NSString *errorMessage))reply {
    if (!message.frameInfo.isMainFrame || ![message.body isKindOfClass:[NSDictionary class]]) {
        reply(nil, @"Invalid message.");
        return;
    }
    NSDictionary *body = message.body;
    NSString *action = body[@"action"];
    if (![action isKindOfClass:[NSString class]]) {
        reply(nil, @"Invalid action.");
    } else if ([action isEqualToString:@"save"]) {
        if ([self saveText:body[@"data"]]) reply(@YES, nil);
        else reply(nil, @"Garage could not save the journal.");
    } else if ([action isEqualToString:@"appearance"] && [body[@"data"] isKindOfClass:[NSString class]]) {
        [self applyTheme:body[@"data"]];
        reply(@YES, nil);
    } else if ([action isEqualToString:@"checkUpdate"]) {
        NSURL *url = [NSURL URLWithString:@"https://api.github.com/repos/kkkessel/Garage/releases/latest"];
        NSURLSessionConfiguration *options = [NSURLSessionConfiguration ephemeralSessionConfiguration];
        options.timeoutIntervalForRequest = 10;
        options.timeoutIntervalForResource = 15;
        options.HTTPCookieStorage = nil;
        options.URLCredentialStorage = nil;
        NSURLSession *session = [NSURLSession sessionWithConfiguration:options delegate:nil delegateQueue:nil];
        [[session dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
            NSHTTPURLResponse *http = [response isKindOfClass:[NSHTTPURLResponse class]] ? (NSHTTPURLResponse *)response : nil;
            NSInteger status = error ? 0 : http.statusCode;
            id parsed = (status == 200 && data.length && data.length <= 512 * 1024)
                     ? [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL] : nil;
            NSDictionary *result = @{@"status": @(status), @"release": [parsed isKindOfClass:[NSDictionary class]] ? parsed : [NSNull null]};
            [[NSOperationQueue mainQueue] addOperationWithBlock:^{ reply(result, nil); }];
        }] resume];
        [session finishTasksAndInvalidate];
    } else if ([action isEqualToString:@"downloadUpdate"]) {
        NSString *version = body[@"data"];
        if (![version isKindOfClass:[NSString class]] || version.length > 20 ||
            [version rangeOfString:@"^(0|[1-9][0-9]{0,5})[.](0|[1-9][0-9]{0,5})[.](0|[1-9][0-9]{0,5})$" options:NSRegularExpressionSearch].location == NSNotFound) {
            reply(nil, @"Invalid version.");
            return;
        }
        NSURL *url = [NSURL URLWithString:[NSString stringWithFormat:
            @"https://github.com/kkkessel/Garage/releases/download/v%@/Garage-%@.ipa", version, version]];
        [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:^(BOOL success) { reply(@(success), nil); }];
    } else if ([action isEqualToString:@"export"]) {
        if ([self shareBackup:body[@"data"]]) reply(@YES, nil);
        else reply(nil, @"Garage could not export the backup.");
    } else {
        reply(nil, @"Unknown action.");
    }
}

@end

@interface GarageDelegate : UIResponder <UIApplicationDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

@implementation GarageDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions {
    self.window = [[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds];
    self.window.rootViewController = [[GarageController alloc] init];
    [self.window makeKeyAndVisible];
    return YES;
}

@end

int main(int argc, char **argv) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass([GarageDelegate class]));
    }
}
