.class public Lcom/shivbharat/sbioffice/PermAsk;
.super Ljava/lang/Object;
.implements Ljava/lang/Runnable;

.method public constructor <init>()V
    .registers 1
    invoke-direct {p0}, Ljava/lang/Object;-><init>()V
    return-void
.end method

.method public run()V
    .registers 7
    :try_start_0
    sget-object v0, Lcom/shivbharat/sbioffice/MainActivity;->inst:Lcom/shivbharat/sbioffice/MainActivity;
    if-eqz v0, :fin
    const/4 v1, 0x4
    new-array v1, v1, [Ljava/lang/String;
    const/4 v2, 0x0
    const-string v3, "android.permission.CAMERA"
    aput-object v3, v1, v2
    const/4 v2, 0x1
    const-string v3, "android.permission.ACCESS_FINE_LOCATION"
    aput-object v3, v1, v2
    const/4 v2, 0x2
    const-string v3, "android.permission.ACCESS_COARSE_LOCATION"
    aput-object v3, v1, v2
    const/4 v2, 0x3
    const-string v3, "android.permission.POST_NOTIFICATIONS"
    aput-object v3, v1, v2
    const/4 v2, 0x1
    invoke-virtual {v0, v1, v2}, Lcom/shivbharat/sbioffice/MainActivity;->requestPermissions([Ljava/lang/String;I)V
    :fin
    nop
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0
    :catch_0
    return-void
.end method
