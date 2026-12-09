.class public Lcom/shivbharat/sbioffice/MainActivity;
.super Landroid/app/Activity;

.field private web:Landroid/webkit/WebView;

.field public static inst:Lcom/shivbharat/sbioffice/MainActivity;

.method public constructor <init>()V
    .registers 1
    invoke-direct {p0}, Landroid/app/Activity;-><init>()V
    return-void
.end method

.method protected onCreate(Landroid/os/Bundle;)V
    .registers 9

    invoke-super {p0, p1}, Landroid/app/Activity;->onCreate(Landroid/os/Bundle;)V
    sput-object p0, Lcom/shivbharat/sbioffice/MainActivity;->inst:Lcom/shivbharat/sbioffice/MainActivity;

    invoke-virtual {p0}, Lcom/shivbharat/sbioffice/MainActivity;->getWindow()Landroid/view/Window;
    move-result-object v0
    const v1, -0x70f4e0
    invoke-virtual {v0, v1}, Landroid/view/Window;->setStatusBarColor(I)V

    new-instance v0, Landroid/webkit/WebView;
    invoke-direct {v0, p0}, Landroid/webkit/WebView;-><init>(Landroid/content/Context;)V
    iput-object v0, p0, Lcom/shivbharat/sbioffice/MainActivity;->web:Landroid/webkit/WebView;

    invoke-virtual {v0}, Landroid/webkit/WebView;->getSettings()Landroid/webkit/WebSettings;
    move-result-object v1
    const/4 v2, 0x1
    const/4 v3, 0x0
    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setJavaScriptEnabled(Z)V
    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setDomStorageEnabled(Z)V
    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setGeolocationEnabled(Z)V
    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setDatabaseEnabled(Z)V
    invoke-virtual {v1, v3}, Landroid/webkit/WebSettings;->setMediaPlaybackRequiresUserGesture(Z)V

    invoke-virtual {v1}, Landroid/webkit/WebSettings;->getUserAgentString()Ljava/lang/String;
    move-result-object v4
    new-instance v5, Ljava/lang/StringBuilder;
    invoke-direct {v5}, Ljava/lang/StringBuilder;-><init>()V
    invoke-virtual {v5, v4}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;
    const-string v4, " SBIOfficeApp/1.5"
    invoke-virtual {v5, v4}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;
    invoke-virtual {v5}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
    move-result-object v4
    invoke-virtual {v1, v4}, Landroid/webkit/WebSettings;->setUserAgentString(Ljava/lang/String;)V

    invoke-static {}, Landroid/webkit/CookieManager;->getInstance()Landroid/webkit/CookieManager;
    move-result-object v4
    invoke-virtual {v4, v2}, Landroid/webkit/CookieManager;->setAcceptCookie(Z)V

    new-instance v4, Lcom/shivbharat/sbioffice/Client;
    invoke-direct {v4, p0}, Lcom/shivbharat/sbioffice/Client;-><init>(Landroid/app/Activity;)V
    invoke-virtual {v0, v4}, Landroid/webkit/WebView;->setWebViewClient(Landroid/webkit/WebViewClient;)V

    new-instance v4, Lcom/shivbharat/sbioffice/Chrome;
    invoke-direct {v4}, Lcom/shivbharat/sbioffice/Chrome;-><init>()V
    invoke-virtual {v0, v4}, Landroid/webkit/WebView;->setWebChromeClient(Landroid/webkit/WebChromeClient;)V

    new-instance v4, Lcom/shivbharat/sbioffice/Bridge;
    invoke-direct {v4, p0}, Lcom/shivbharat/sbioffice/Bridge;-><init>(Landroid/content/Context;)V
    const-string v5, "SBIApp"
    invoke-virtual {v0, v4, v5}, Landroid/webkit/WebView;->addJavascriptInterface(Ljava/lang/Object;Ljava/lang/String;)V

    invoke-virtual {p0, v0}, Lcom/shivbharat/sbioffice/MainActivity;->setContentView(Landroid/view/View;)V

    invoke-virtual {p0}, Lcom/shivbharat/sbioffice/MainActivity;->getIntent()Landroid/content/Intent;
    move-result-object v4
    invoke-static {v4}, Lcom/shivbharat/sbioffice/MainActivity;->pageOf(Landroid/content/Intent;)Ljava/lang/String;
    move-result-object v4
    invoke-virtual {v0, v4}, Landroid/webkit/WebView;->loadUrl(Ljava/lang/String;)V

    const/4 v4, 0x4
    new-array v4, v4, [Ljava/lang/String;
    const-string v5, "android.permission.CAMERA"
    aput-object v5, v4, v3
    const-string v5, "android.permission.ACCESS_FINE_LOCATION"
    aput-object v5, v4, v2
    const/4 v6, 0x2
    const-string v5, "android.permission.ACCESS_COARSE_LOCATION"
    aput-object v5, v4, v6
    const/4 v6, 0x3
    const-string v5, "android.permission.POST_NOTIFICATIONS"
    aput-object v5, v4, v6
    invoke-virtual {p0, v4, v2}, Lcom/shivbharat/sbioffice/MainActivity;->requestPermissions([Ljava/lang/String;I)V

    return-void
.end method

.method public onRequestPermissionsResult(I[Ljava/lang/String;[I)V
    .registers 5
    iget-object v0, p0, Lcom/shivbharat/sbioffice/MainActivity;->web:Landroid/webkit/WebView;
    if-eqz v0, :done
    invoke-virtual {v0}, Landroid/webkit/WebView;->reload()V
    :done
    return-void
.end method

.method public onBackPressed()V
    .registers 3
    iget-object v0, p0, Lcom/shivbharat/sbioffice/MainActivity;->web:Landroid/webkit/WebView;
    if-eqz v0, :fin
    invoke-virtual {v0}, Landroid/webkit/WebView;->canGoBack()Z
    move-result v1
    if-eqz v1, :fin
    invoke-virtual {v0}, Landroid/webkit/WebView;->goBack()V
    return-void
    :fin
    invoke-super {p0}, Landroid/app/Activity;->onBackPressed()V
    return-void
.end method

.method public static pageOf(Landroid/content/Intent;)Ljava/lang/String;
    .registers 4
    const-string v0, "https://erp.shiv-bharat.com/sbi_office"
    if-eqz p0, :done
    :try_start_0
    const-string v1, "u"
    invoke-virtual {p0, v1}, Landroid/content/Intent;->getStringExtra(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v1
    if-eqz v1, :done
    const-string v2, "https://erp.shiv-bharat.com/sbi_office"
    invoke-virtual {v1, v2}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
    move-result v2
    if-eqz v2, :done
    move-object v0, v1
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0
    :catch_0
    :done
    return-object v0
.end method

.method protected onNewIntent(Landroid/content/Intent;)V
    .registers 5
    invoke-super {p0, p1}, Landroid/app/Activity;->onNewIntent(Landroid/content/Intent;)V
    invoke-virtual {p0, p1}, Lcom/shivbharat/sbioffice/MainActivity;->setIntent(Landroid/content/Intent;)V
    :try_start_0
    const-string v0, "u"
    invoke-virtual {p1, v0}, Landroid/content/Intent;->getStringExtra(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v0
    if-eqz v0, :fin
    iget-object v1, p0, Lcom/shivbharat/sbioffice/MainActivity;->web:Landroid/webkit/WebView;
    if-eqz v1, :fin
    invoke-static {p1}, Lcom/shivbharat/sbioffice/MainActivity;->pageOf(Landroid/content/Intent;)Ljava/lang/String;
    move-result-object v2
    invoke-virtual {v1, v2}, Landroid/webkit/WebView;->loadUrl(Ljava/lang/String;)V
    :fin
    nop
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0
    :catch_0
    return-void
.end method
