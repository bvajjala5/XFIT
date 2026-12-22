# Store attribution links (per-channel UTM)

Play Console's acquisition report attributes installs by the UTM
parameters on the clicked Play Store link (`utm_source`, `utm_medium`,
`utm_campaign`) when the install happens shortly after the click.
Use exactly one link per channel — never reuse another channel's link.

Base: `https://play.google.com/store/apps/details?id=com.uttar.fitness`

| Channel | Link |
|---|---|
| Website landing (primary button) | `https://play.google.com/store/apps/details?id=com.uttar.fitness&pcampaignid=web_share&utm_source=website&utm_medium=landing&utm_campaign=launch_dec2026` |
| Reddit (each subreddit gets its own) | `https://play.google.com/store/apps/details?id=com.uttar.fitness&utm_source=reddit&utm_medium=organic&utm_campaign=launch_dec2026` |
| Reddit r/SideProject | `…&utm_source=reddit_sideproject&utm_medium=organic&utm_campaign=launch_dec2026` |
| Reddit r/RoastMyStartup | `…&utm_source=reddit_roast&utm_medium=organic&utm_campaign=launch_dec2026` |
| Reddit r/AlphaandBetausers | `…&utm_source=reddit_betatesters&utm_medium=organic&utm_campaign=launch_dec2026` |
| YouTube (video description / pinned comment) | `…&utm_source=youtube&utm_medium=video&utm_campaign=launch_dec2026` |
| Instagram (bio / reel caption link) | `…&utm_source=instagram&utm_medium=social&utm_campaign=launch_dec2026` |
| TikTok | `…&utm_source=tiktok&utm_medium=social&utm_campaign=launch_dec2026` |
| Google Group announcement | `…&utm_source=google_group&utm_medium=community&utm_campaign=launch_dec2026` |
| Product Hunt | `…&utm_source=product_hunt&utm_medium=launch&utm_campaign=launch_dec2026` |
| X / Twitter | `…&utm_source=x&utm_medium=social&utm_campaign=launch_dec2026` |

Full URLs (copy-paste ready):

- Reddit: https://play.google.com/store/apps/details?id=com.uttar.fitness&utm_source=reddit&utm_medium=organic&utm_campaign=launch_dec2026
- YouTube: https://play.google.com/store/apps/details?id=com.uttar.fitness&utm_source=youtube&utm_medium=video&utm_campaign=launch_dec2026
- Instagram: https://play.google.com/store/apps/details?id=com.uttar.fitness&utm_source=instagram&utm_medium=social&utm_campaign=launch_dec2026
- TikTok: https://play.google.com/store/apps/details?id=com.uttar.fitness&utm_source=tiktok&utm_medium=social&utm_campaign=launch_dec2026
- Google Group: https://play.google.com/store/apps/details?id=com.uttar.fitness&utm_source=google_group&utm_medium=community&utm_campaign=launch_dec2026
- Product Hunt: https://play.google.com/store/apps/details?id=com.uttar.fitness&utm_source=product_hunt&utm_medium=launch&utm_campaign=launch_dec2026

## Reading the results

Play Console → Statistics → metric **User acquisition (New users)** →
dimension **Referrer** (instead of Country) breaks first-time installs
down by `utm_source`. Data lags ~24–72h and only attributes installs
that happen soon after the click, so treat it as directional, not
accounting. At current volumes (single-digit daily installs), wait
for at least a few installs per channel before judging it.
