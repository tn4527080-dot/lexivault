# Hướng dẫn đưa LexiVault lên Render (Chạy 24/7, tắt laptop điện thoại vẫn học được)

Thư mục này đã cấu hình sẵn `render.yaml`, `requirements.txt`, `Procfile`, `static/sw.js` (PWA mở được cả khi mất mạng) và tự động sao lưu tài khoản SQLite lên GitHub Gist riêng tư để **không bị mất tài khoản khi gói Free của Render tạm ngủ sau 15 phút**.

---

## Cách A: Nhanh nhất (Không cần cài Git trên máy tính)

### Bước 1: Tạo 1 GitHub Token miễn phí
1. Đăng nhập GitHub rồi mở link này (đã chọn sẵn 2 quyền `repo` và `gist`):
   https://github.com/settings/tokens/new?scopes=repo,gist&description=LexiVault+Render
2. Kéo xuống cuối trang bấm **Generate token** và copy đoạn mã bắt đầu bằng `ghp_...`.

### Bước 2: Đẩy toàn bộ code lên GitHub bằng 1 lệnh Python
Mở PowerShell và chạy:
```powershell
python "C:\Users\minht\.gemini\antigravity\scratch\LexiVault\deploy_to_github.py"
```
Dán GitHub Token vừa copy vào → script tự tạo kho `lexivault` trên GitHub, tải đủ mã nguồn (bỏ qua dữ liệu cá nhân) và in ra một **link Render 1-click**.

### Bước 3: Bấm Deploy trên Render (Miễn phí)
1. Mở link `https://dashboard.render.com/blueprint/new?repo=...` vừa được in ra (đăng nhập Render bằng tài khoản GitHub).
2. Ở ô **`LEXIVAULT_BACKUP_GIST_TOKEN`**, dán đúng đoạn GitHub Token `ghp_...` ở Bước 1 (để Render tự động lưu/khôi phục toàn bộ tài khoản đồng bộ qua Gist riêng tư mỗi khi server ngủ và bật lại).
3. Bấm **Deploy Blueprint** / **Apply**. Sau khoảng 1–2 phút, bạn nhận được link vĩnh viễn dạng:
   `https://lexivault-xxxx.onrender.com`

---

## Cách B: Kéo thả trực tiếp trên web GitHub (nếu không muốn chạy script)

1. Vào https://github.com/new → tạo kho tên `lexivault`.
2. Bấm **uploading an existing file** → kéo thả các tệp `server.py`, `render.yaml`, `requirements.txt`, `Procfile`, `.gitignore` và hai thư mục `static`, `tests` (KHÔNG tải thư mục `data`).
3. Vào https://dashboard.render.com → **New +** → **Blueprint** (hoặc **Web Service**) → chọn kho `lexivault` → điền `LEXIVAULT_BACKUP_GIST_TOKEN` → **Deploy**.

---

## Chuyển dữ liệu bạn đang học sang link mới & Cài lên điện thoại

1. Mở bản cũ ở `http://127.0.0.1:8765` → bấm nút **Đồng bộ** trên góc phải → tab **File sao lưu** → **Xuất file sao lưu** (`.lexivault.json`).
2. Mở link `https://lexivault-xxxx.onrender.com` mới → **Đồng bộ** → **File sao lưu** → **Nhập file sao lưu**.
3. Chuyển qua tab **Tài khoản Server** → tạo tài khoản + mã PIN. Từ giờ mở link đó trên điện thoại (kể cả 4G, laptop tắt hoàn toàn), đăng nhập cùng tài khoản là mọi tiến độ FSRS-6 tự động đồng bộ.
4. **Cài như App trên điện thoại:**
   - **Android (Chrome):** Mở link → menu `⋮` → **Cài đặt ứng dụng / Thêm vào màn hình chính**.
   - **iPhone (Safari):** Mở link → nút **Chia sẻ** → **Thêm vào Màn hình chính**.
   - Nhờ Service Worker offline-first, lần sau mở app trên điện thoại sẽ vào ngay trong <0.2 giây kể cả khi mạng yếu hoặc Render đang thức dậy.
