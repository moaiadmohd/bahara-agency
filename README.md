# وكالة البحارة — دليل التشغيل والنشر

## المحتويات
- `server.js` — Backend (Node.js + Express)
- `public/index.html` — الموقع الرئيسي
- `public/admin/index.html` — لوحة التحكم (مخفية)
- `data/site.json` — بيانات الموقع
- `uploads/` — الصور المرفوعة
- `.env` — الإعدادات السرية

---

## 🚀 التشغيل المحلي

```bash
# 1. نسخ ملف الإعدادات
cp .env.example .env

# 2. تعديل .env (مهم!)
nano .env

# 3. تثبيت المكتبات
npm install

# 4. تشغيل السيرفر
npm start

# الموقع على: http://localhost:3000
# لوحة التحكم: http://localhost:3000/bahara-admin-x7k2m
```

---

## ⚙️ ملف .env الإعدادات

```env
PORT=3000
ADMIN_PATH=bahara-admin-x7k2m    # ← غيّر هذا لرابط سري
ADMIN_PASSWORD=bahara2025         # ← كلمة مرور لوحة التحكم
JWT_SECRET=random-string-here     # ← سلسلة عشوائية طويلة
PEXELS_API_KEY=your-key-here      # ← مفتاح Pexels API
```

---

## 🌐 الرفع على Render.com (مجاني — موصى به)

### الخطوات:

1. **ارفع الملفات على GitHub**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git push origin main
   ```

2. **اذهب إلى render.com** وأنشئ حساباً

3. **New → Web Service** → اربط بـ GitHub repo

4. **الإعدادات:**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Environment: Node

5. **Environment Variables** — أضف كل متغيرات .env

6. **ربط الدومين:**
   - في Render: Settings → Custom Domain → أضف `bahara.sa`
   - في مزود الدومين: أضف CNAME يشير لـ Render URL

---

## 🌐 الرفع على DigitalOcean / VPS

```bash
# على السيرفر
sudo apt update && sudo apt install nodejs npm nginx -y

# رفع الملفات
scp -r . user@your-server:/var/www/bahara

# تثبيت وتشغيل
cd /var/www/bahara
npm install
npm install -g pm2
pm2 start server.js --name bahara
pm2 save && pm2 startup

# Nginx config
sudo nano /etc/nginx/sites-available/bahara
```

```nginx
server {
    listen 80;
    server_name bahara.sa www.bahara.sa;
    
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
    
    client_max_body_size 50M;
}
```

```bash
sudo ln -s /etc/nginx/sites-available/bahara /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# SSL مجاني
sudo apt install certbot python3-certbot-nginx -y
sudo certbot --nginx -d bahara.sa -d www.bahara.sa
```

---

## 📧 Zoho للإيميل + استضافة الموقع

**Zoho Mail** → فقط للإيميلات، لا يدعم Node.js

**الحل:** استخدم Render.com أو DigitalOcean للموقع + Zoho للإيميل:

```
bahara.sa   → A Record → IP السيرفر (DigitalOcean)
mail.bahara.sa → MX Record → Zoho (للإيميل)
```

**لا تعارض** بين الاثنين — الموقع على سيرفر منفصل والإيميل على Zoho.

---

## 🔑 لوحة التحكم

- الرابط: `bahara.sa/ADMIN_PATH` (من .env)
- **مخفية** — لا يعرف الرابط إلا أنت
- JWT Authentication — 7 أيام صلاحية
- البيانات تُحفظ في `data/site.json`

---

## 🔒 الأمان

1. **غيّر ADMIN_PATH** لشيء غير متوقع مثل: `my-secret-panel-2025`
2. **غيّر JWT_SECRET** لسلسلة عشوائية طويلة
3. **HTTPS** — استخدم Certbot أو Cloudflare
4. **Cloudflare** — يوفر حماية إضافية ومجانية

---

## 📸 Pexels API

1. اذهب إلى pexels.com/api
2. أنشئ حساباً وأنشئ API Key مجاني
3. أضفه في .env: `PEXELS_API_KEY=your-key`
4. ابحث عن الصور من لوحة التحكم → مكتبة Pexels
