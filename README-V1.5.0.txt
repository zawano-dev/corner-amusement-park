轉角遊樂園｜V1.5.0 私人小說閱讀
適用角色卡 V1.4.9 與作者工作室 V1.6.8.2。

更新方式（只上傳下列四個網站檔案）：
1. 解壓縮 ZIP。
2. GitHub 專案 main 根目錄上傳 index.html、sw.js，覆蓋原檔。
   https://github.com/zawano-dev/corner-amusement-park/upload/main
3. 將 reader 資料夾及其 index.html、reader.js 上傳到根目錄；
   若已有 reader 資料夾，直接覆蓋其中這兩個檔案。
   不需要上傳 README，也不要更新 studio 資料夾、config.js 或 Supabase。
4. GitHub Pages 部署完成後，重整遊樂園首頁，登入並點「小說閱讀」。
   也可以直接開啟：
   https://zawano-dev.github.io/corner-amusement-park/reader/
5. 後台完成雲端同步後，前台可按「重新整理」取得最新版。

讀者預覽（預設）：作品 isPublic === true ＋章節存在 published 快照。
即使草稿已修改，也只顯示最後發布的內容。作品、分部與章節目錄依目前
後台排序與作品資訊，字數和章節數僅計算已發布章節。
作者閱覽：可切換查看所有作品與目前的草稿內容，但不顯示私人註解。
私人閱讀不提供任何編輯、發布、刪除操作。
閱讀字級、字體、行距、底色、直橫排、進度僅存於目前瀏覽器。
外部圖片必須自行點擊載入；作品卡簡介不載入圖片。
限制級閱讀提示為私人試閱；放棄搭乘返回作品目錄。
正式公開 API、分級實際公開存取控制、公開角色卡連結、便利貼、
防盜措施未啟用。本次不調整任何 RLS 或 SQL。

安全：沿用原 Supabase Auth 與 owner-only studio_archive RLS，
查詢本帳號資料，失去登入時清除畫面及記憶體中的資料。
不將稿件寫入 localStorage，不將正文放進 ZIP，不快取雲端資料。
前台為唯讀，只有讀取查詢，沒有稿件儲存或發布請求。
正式公開時需另建立真正只提供公開快照的資料端點，不能開放私人 archive。

驗證：以虛構測試資料模擬登入、未登入、公開及私密作品、發布快照、
未發布草稿、私人註解、HTML 安全處理、章節前後切換、R18 提示、
閱讀設定及 390／320px 手機尺寸。未連線正式 Supabase 或實機 iPhone。
