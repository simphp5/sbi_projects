.class public Lcom/shivbharat/sbioffice/PushTask;
.super Ljava/lang/Object;
.implements Ljava/lang/Runnable;

.field private c:Landroid/content/Context;
.field private ck:Ljava/lang/String;
.field private pr:Landroid/content/BroadcastReceiver$PendingResult;

.method public constructor <init>(Landroid/content/Context;Ljava/lang/String;Landroid/content/BroadcastReceiver$PendingResult;)V
    .registers 4
    invoke-direct {p0}, Ljava/lang/Object;-><init>()V
    iput-object p1, p0, Lcom/shivbharat/sbioffice/PushTask;->c:Landroid/content/Context;
    iput-object p2, p0, Lcom/shivbharat/sbioffice/PushTask;->ck:Ljava/lang/String;
    iput-object p3, p0, Lcom/shivbharat/sbioffice/PushTask;->pr:Landroid/content/BroadcastReceiver$PendingResult;
    return-void
.end method

.method public run()V
    .registers 16
    # v0 = next seconds
    const/16 v0, 0x12c
    iget-object v1, p0, Lcom/shivbharat/sbioffice/PushTask;->ck:Ljava/lang/String;
    if-nez v1, :have_cookie
    const/16 v0, 0x708
    goto :done
    :have_cookie
    :try_start_0
    new-instance v2, Ljava/net/URL;
    const-string v3, "https://erp.shiv-bharat.com/api/method/sbi_office_punch?act=push"
    invoke-direct {v2, v3}, Ljava/net/URL;-><init>(Ljava/lang/String;)V
    invoke-virtual {v2}, Ljava/net/URL;->openConnection()Ljava/net/URLConnection;
    move-result-object v2
    check-cast v2, Ljava/net/HttpURLConnection;
    const/16 v3, 0x4e20
    invoke-virtual {v2, v3}, Ljava/net/HttpURLConnection;->setConnectTimeout(I)V
    invoke-virtual {v2, v3}, Ljava/net/HttpURLConnection;->setReadTimeout(I)V
    const-string v3, "Cookie"
    invoke-virtual {v2, v3, v1}, Ljava/net/HttpURLConnection;->setRequestProperty(Ljava/lang/String;Ljava/lang/String;)V
    const-string v3, "Accept"
    const-string v4, "application/json"
    invoke-virtual {v2, v3, v4}, Ljava/net/HttpURLConnection;->setRequestProperty(Ljava/lang/String;Ljava/lang/String;)V
    const-string v3, "User-Agent"
    const-string v4, "SBIOfficeApp/1.5"
    invoke-virtual {v2, v3, v4}, Ljava/net/HttpURLConnection;->setRequestProperty(Ljava/lang/String;Ljava/lang/String;)V
    invoke-virtual {v2}, Ljava/net/HttpURLConnection;->getResponseCode()I
    move-result v3
    const/16 v4, 0xc8
    if-eq v3, v4, :ok200
    const/16 v0, 0x708
    invoke-virtual {v2}, Ljava/net/HttpURLConnection;->disconnect()V
    goto :done_try
    :ok200
    invoke-virtual {v2}, Ljava/net/HttpURLConnection;->getInputStream()Ljava/io/InputStream;
    move-result-object v3
    new-instance v4, Ljava/io/ByteArrayOutputStream;
    invoke-direct {v4}, Ljava/io/ByteArrayOutputStream;-><init>()V
    const/16 v5, 0x1000
    new-array v5, v5, [B
    :read_loop
    invoke-virtual {v3, v5}, Ljava/io/InputStream;->read([B)I
    move-result v6
    if-lez v6, :read_end
    const/4 v7, 0x0
    invoke-virtual {v4, v5, v7, v6}, Ljava/io/ByteArrayOutputStream;->write([BII)V
    goto :read_loop
    :read_end
    invoke-virtual {v3}, Ljava/io/InputStream;->close()V
    invoke-virtual {v2}, Ljava/net/HttpURLConnection;->disconnect()V
    new-instance v6, Ljava/lang/String;
    invoke-virtual {v4}, Ljava/io/ByteArrayOutputStream;->toByteArray()[B
    move-result-object v7
    const-string v8, "UTF-8"
    invoke-direct {v6, v7, v8}, Ljava/lang/String;-><init>([BLjava/lang/String;)V
    new-instance v7, Lorg/json/JSONObject;
    invoke-direct {v7, v6}, Lorg/json/JSONObject;-><init>(Ljava/lang/String;)V
    const-string v8, "message"
    invoke-virtual {v7, v8}, Lorg/json/JSONObject;->optJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;
    move-result-object v7
    if-eqz v7, :done_try
    const-string v8, "next"
    const/16 v9, 0x12c
    invoke-virtual {v7, v8, v9}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I
    move-result v0
    const-string v8, "n"
    invoke-virtual {v7, v8}, Lorg/json/JSONObject;->optJSONArray(Ljava/lang/String;)Lorg/json/JSONArray;
    move-result-object v8
    if-eqz v8, :done_try
    # base id = 5000 + (now/1000 % 100000) * 4
    invoke-static {}, Ljava/lang/System;->currentTimeMillis()J
    move-result-wide v9
    const-wide/16 v11, 0x3e8
    div-long/2addr v9, v11
    const-wide/32 v11, 0x186a0
    rem-long/2addr v9, v11
    long-to-int v9, v9
    mul-int/lit8 v9, v9, 0x4
    add-int/lit16 v9, v9, 0x1388
    const/4 v10, 0x0
    :item_loop
    invoke-virtual {v8}, Lorg/json/JSONArray;->length()I
    move-result v11
    if-ge v10, v11, :done_try
    const/4 v11, 0x4
    if-lt v10, v11, :item_ok
    goto :done_try
    :item_ok
    invoke-virtual {v8, v10}, Lorg/json/JSONArray;->getJSONObject(I)Lorg/json/JSONObject;
    move-result-object v11
    const-string v12, "t"
    invoke-virtual {v11, v12}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v12
    const-string v13, "b"
    invoke-virtual {v11, v13}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v13
    const-string v14, "u"
    invoke-virtual {v11, v14}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v1
    iget-object v14, p0, Lcom/shivbharat/sbioffice/PushTask;->c:Landroid/content/Context;
    add-int v11, v9, v10
    invoke-virtual {v1}, Ljava/lang/String;->length()I
    move-result v2
    if-gtz v2, :with_link
    invoke-static {v14, v11, v12, v13}, Lcom/shivbharat/sbioffice/ReminderReceiver;->show(Landroid/content/Context;ILjava/lang/String;Ljava/lang/String;)V
    goto :shown
    :with_link
    move-object v2, v14
    move v3, v11
    move-object v4, v12
    move-object v5, v13
    move-object v6, v1
    invoke-static/range {v2 .. v6}, Lcom/shivbharat/sbioffice/ReminderReceiver;->showGo(Landroid/content/Context;ILjava/lang/String;Ljava/lang/String;Ljava/lang/String;)V
    :shown
    add-int/lit8 v10, v10, 0x1
    goto :item_loop
    :done_try
    nop
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0
    goto :done
    :catch_0
    nop
    :done
    const/16 v1, 0x3c
    if-ge v0, v1, :next_ok
    move v0, v1
    :next_ok
    :try_start_1
    iget-object v1, p0, Lcom/shivbharat/sbioffice/PushTask;->c:Landroid/content/Context;
    invoke-static {v1, v0}, Lcom/shivbharat/sbioffice/Push;->schedule(Landroid/content/Context;I)V
    :try_end_1
    .catch Ljava/lang/Throwable; {:try_start_1 .. :try_end_1} :catch_1
    :catch_1
    :try_start_2
    iget-object v1, p0, Lcom/shivbharat/sbioffice/PushTask;->pr:Landroid/content/BroadcastReceiver$PendingResult;
    if-eqz v1, :fin
    invoke-virtual {v1}, Landroid/content/BroadcastReceiver$PendingResult;->finish()V
    :fin
    nop
    :try_end_2
    .catch Ljava/lang/Throwable; {:try_start_2 .. :try_end_2} :catch_2
    :catch_2
    return-void
.end method
