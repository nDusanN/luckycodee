#!/bin/bash
# Lucky Kodee preko interneta: telefoni mogu biti na bilo kom Wi-Fi-ju ili mobilnim podacima.
# Laptopu treba samo internet. Prvi put instalira cloudflared (besplatno, bez naloga).
cd "$(dirname "$0")" || exit 1
export LK_TUNNEL=1
source "./scripts/start.sh"
