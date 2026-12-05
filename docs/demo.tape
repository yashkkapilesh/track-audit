# Record the README demo with vhs (https://github.com/charmbracelet/vhs):
#   vhs docs/demo.tape
Output docs/demo.gif
Set FontSize 15
Set Width 1200
Set Height 760
Set Theme "GitHub Light"

Type "npx track-audit --demo"
Enter
Sleep 4s
Type "npx track-audit init src > tracking-plan.yaml"
Enter
Sleep 2s
