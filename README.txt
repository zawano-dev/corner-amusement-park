轉角遊樂園 V1.1
1. 解壓縮，將 config.js 的 url 和 key 填入既有 Supabase 專案公開連線資料（勿使用 secret/service_role）。
2. 將全部網站檔案上傳原 GitHub Pages repo 根目錄，取代舊 index.html。既有資料庫不必重建；首次部署才執行 schema.sql。
3. Supabase Authentication 建立自己的使用者並關閉公開註冊。設定 Site URL 與 Redirect URLs 為 GitHub Pages 網址，供忘記密碼使用。
4. iPhone Chrome 開啟 HTTPS 網址，分享 → 加入主畫面；若沒有此選項，使用 Safari 加入。
5. 本機資料與雲端資料分開。登入前先備份 JSON；匯入會取代目前資料。不同裝置不要同時編輯，以免整份資料互相覆蓋。
6. PWA 僅快取網站外殼，不快取私人資料；不支援離線雲端編輯。
7. 保留 V1 的功能及限制；未實作關係圖、歷史紀錄、拖曳排序等。
8. 尚未進行 iPhone 或 Supabase 實際連線測試。
