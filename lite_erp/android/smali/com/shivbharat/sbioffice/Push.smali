.class public Lcom/shivbharat/sbioffice/Push;
.super Ljava/lang/Object;

# SBI Office: asks the server every few minutes for new reminders / attendance news and shows them with the alarm sound

.field static final URL_PUSH:Ljava/lang/String; = "https://erp.shiv-bharat.com/api/method/sbi_office_punch?act=push"

.method public constructor <init>()V
    .registers 1
    invoke-direct {p0}, Ljava/lang/Object;-><init>()V
    return-void
.end method

.method public static schedule(Landroid/content/Context;I)V
    .registers 12
    # p0 = ctx, p1 = seconds
    invoke-virtual {p0}, Landroid/content/Context;->getApplicationContext()Landroid/content/Context;
    move-result-object v0
    new-instance v1, Landroid/content/Intent;
    const-class v2, Lcom/shivbharat/sbioffice/ReminderReceiver;
    invoke-direct {v1, v0, v2}, Landroid/content/Intent;-><init>(Landroid/content/Context;Ljava/lang/Class;)V
    const-string v2, "m"
    const-string v3, "poll"
    invoke-virtual {v1, v2, v3}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;
    const v2, 0xbdb39
    const/high16 v3, 0xc000000
    invoke-static {v0, v2, v1, v3}, Landroid/app/PendingIntent;->getBroadcast(Landroid/content/Context;ILandroid/content/Intent;I)Landroid/app/PendingIntent;
    move-result-object v2
    const-string v3, "alarm"
    invoke-virtual {v0, v3}, Landroid/content/Context;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;
    move-result-object v3
    check-cast v3, Landroid/app/AlarmManager;
    const/4 v4, 0x3
    invoke-static {v4, p1}, Ljava/lang/Math;->max(II)I
    move-result v4
    int-to-long v4, v4
    const-wide/16 v6, 0x3e8
    mul-long/2addr v4, v6
    invoke-static {}, Ljava/lang/System;->currentTimeMillis()J
    move-result-wide v6
    add-long/2addr v4, v6
    const/4 v6, 0x0
    :try_start_0
    invoke-virtual {v3, v6, v4, v5, v2}, Landroid/app/AlarmManager;->setExactAndAllowWhileIdle(IJLandroid/app/PendingIntent;)V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0
    return-void
    :catch_0
    :try_start_1
    invoke-virtual {v3, v6, v4, v5, v2}, Landroid/app/AlarmManager;->setAndAllowWhileIdle(IJLandroid/app/PendingIntent;)V
    :try_end_1
    .catch Ljava/lang/Throwable; {:try_start_1 .. :try_end_1} :catch_1
    :catch_1
    return-void
.end method

.method static cookie(Landroid/content/Context;)Ljava/lang/String;
    .registers 6
    # p0 = application context
    const/4 v0, 0x0
    :try_start_0
    invoke-static {}, Landroid/webkit/CookieManager;->getInstance()Landroid/webkit/CookieManager;
    move-result-object v1
    const-string v2, "https://erp.shiv-bharat.com/api/method/sbi_office_punch?act=push"
    invoke-virtual {v1, v2}, Landroid/webkit/CookieManager;->getCookie(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v0
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0
    goto :got
    :catch_0
    const/4 v0, 0x0
    :got
    if-eqz v0, :saved
    const-string v1, "sid="
    invoke-virtual {v0, v1}, Ljava/lang/String;->indexOf(Ljava/lang/String;)I
    move-result v1
    if-ltz v1, :saved
    :try_start_1
    const-string v1, "sbo"
    const/4 v2, 0x0
    invoke-virtual {p0, v1, v2}, Landroid/content/Context;->getSharedPreferences(Ljava/lang/String;I)Landroid/content/SharedPreferences;
    move-result-object v1
    invoke-interface {v1}, Landroid/content/SharedPreferences;->edit()Landroid/content/SharedPreferences$Editor;
    move-result-object v1
    const-string v2, "ck"
    invoke-interface {v1, v2, v0}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;
    move-result-object v1
    invoke-interface {v1}, Landroid/content/SharedPreferences$Editor;->apply()V
    :try_end_1
    .catch Ljava/lang/Throwable; {:try_start_1 .. :try_end_1} :catch_1
    :catch_1
    return-object v0
    :saved
    const/4 v0, 0x0
    :try_start_2
    const-string v1, "sbo"
    const/4 v2, 0x0
    invoke-virtual {p0, v1, v2}, Landroid/content/Context;->getSharedPreferences(Ljava/lang/String;I)Landroid/content/SharedPreferences;
    move-result-object v1
    const-string v2, "ck"
    const/4 v3, 0x0
    invoke-interface {v1, v2, v3}, Landroid/content/SharedPreferences;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    move-result-object v0
    :try_end_2
    .catch Ljava/lang/Throwable; {:try_start_2 .. :try_end_2} :catch_2
    return-object v0
    :catch_2
    const/4 v0, 0x0
    return-object v0
.end method

.method public static saveCookie(Landroid/content/Context;)V
    .registers 2
    invoke-virtual {p0}, Landroid/content/Context;->getApplicationContext()Landroid/content/Context;
    move-result-object v0
    invoke-static {v0}, Lcom/shivbharat/sbioffice/Push;->cookie(Landroid/content/Context;)Ljava/lang/String;
    return-void
.end method

.method public static poll(Landroid/content/Context;Landroid/content/BroadcastReceiver$PendingResult;)V
    .registers 6
    invoke-virtual {p0}, Landroid/content/Context;->getApplicationContext()Landroid/content/Context;
    move-result-object v0
    invoke-static {v0}, Lcom/shivbharat/sbioffice/Push;->cookie(Landroid/content/Context;)Ljava/lang/String;
    move-result-object v1
    new-instance v2, Lcom/shivbharat/sbioffice/PushTask;
    invoke-direct {v2, v0, v1, p1}, Lcom/shivbharat/sbioffice/PushTask;-><init>(Landroid/content/Context;Ljava/lang/String;Landroid/content/BroadcastReceiver$PendingResult;)V
    new-instance v3, Ljava/lang/Thread;
    invoke-direct {v3, v2}, Ljava/lang/Thread;-><init>(Ljava/lang/Runnable;)V
    invoke-virtual {v3}, Ljava/lang/Thread;->start()V
    return-void
.end method
