# Demo on a single VPS (Docker + automatic HTTPS)

Needs: Ubuntu/Debian VPS, ports 80 and 443 open, Docker. With no domain, use `<ip-with-dashes>.sslip.io`
(for 194.117.64.210: `194-117-64-210.sslip.io`); Caddy gets a real certificate for it. Production mode refuses
plain HTTP (secure cookies), so HTTPS is required.

```bash
# on the VPS
curl -fsSL https://get.docker.com | sh
mkdir -p /opt/exam-abad && cd /opt/exam-abad
# copy the project here (tar from your PC, see below), then:
r() { openssl rand -hex 32; }
pw() { openssl rand -base64 18 | tr -d '/+='; } # readable random password
ADMIN_PW=$(pw); DEMO_PW=$(pw)
cat > .env <<EOF
SITE_HOST=194-117-64-210.sslip.io
DB_PASSWORD=$(r)
SIGNING_SECRET=$(r)
NATIONAL_ID_KEY=$(r)
NATIONAL_ID_HMAC_KEY=$(r)
CAPTCHA_SECRET=$(r)
PASSWORD_PEPPER=$(r)
SEED_ADMIN_PASSWORD=$ADMIN_PW
SEED_DEMO_PASSWORD=$DEMO_PW
MFA_ENFORCE=true
EOF
echo "admin password: $ADMIN_PW   (demo accounts: $DEMO_PW). Save them, then delete this terminal's history."
docker compose -f docker-compose.vps.yml up -d --build
docker compose -f docker-compose.vps.yml logs -f app
```

Update later: copy the new files, run the `up -d --build` line again. Reset the data: `docker compose -f docker-compose.vps.yml down -v`.
Demo accounts: see DEPLOY-RAILWAY.md. Not for real candidates.
