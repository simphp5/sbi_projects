.class public Lcom/shivbharat/sbioffice/BootReceiver;
.super Landroid/content/BroadcastReceiver;

# after the phone restarts (or the app is updated) the reminder checks start again

.method public constructor <init>()V
    .registers 1
    invoke-direct {p0}, Landroid/content/BroadcastReceiver;-><init>()V
    return-void
.end method

.method public onReceive(Landroid/content/Context;Landroid/content/Intent;)V
    .registers 4
    :try_start_0
    const/16 v0, 0x3c
    invoke-static {p1, v0}, Lcom/shivbharat/sbioffice/Push;->schedule(Landroid/content/Context;I)V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0
    :catch_0
    return-void
.end method
