# Signs every commit with an SSH key (GitHub then shows "Verified"). Run once per computer, in this repository:
#   powershell -ExecutionPolicy Bypass -File tools/enable-commit-signing.ps1
# 1. creates a signing-only key (no passphrase prompt skipped: you choose one), 2. tells git to use it for this
# repository, 3. prints the public key to add in GitHub -> Settings -> SSH and GPG keys -> New SSH key -> type "Signing Key".
$key = Join-Path $HOME ".ssh\id_ed25519_signing"
if (-not (Test-Path $key)) { ssh-keygen -t ed25519 -f $key -C "commit-signing" }
git config gpg.format ssh
git config user.signingkey "$key.pub"
git config commit.gpgsign true
git config tag.gpgsign true
Write-Host "`nAdd this public key to GitHub as a *Signing Key*:`n"
Get-Content "$key.pub"
