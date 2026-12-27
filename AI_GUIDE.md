# Blocky World - AI Director guide

**Kung nagla-lag:** buksan ang site na may `?ai` sa dulo ng address, o pindutin ang **🤖 AI Test Mode** sa login. Wireframe ang mundo at mas mababa ang resolution; walang limit sa FPS. Huwag itong gamitin para suriin ang itsura o ang TV.

You control one player in a 3D block game. Reply with ONLY a script in a code block.
One command per line (or separate with ;). Lines starting with # are comments.
Commands run one after another. Put & in front to run a command at the same time as the next ones.

## Map (x = east/west, z = north/south, north = toward the TV = negative z)
Flat grass island, x and z from -39 to 39. y is height (ground = 0).
Places: spawn(0,0) tv(0,-12) door(17,-3.2) house(17,-7.4) shop(9,4.6) cabletable(7,-6) picnic(-7.3,7.4) grill(-7,15.4) pool(-11,11) tree(-13,-7) bench(-2.5,-2)

## Move
walk <x> <z> | walk <place> | walk <playerName>     auto path around walls and objects
run <x> <z> | run <place>                           same, faster
walk forward|back|left|right <steps>                relative to where the player faces
face north|south|east|west|camera|<degrees>|<place> 0=north, 90=east
turn <degrees>                                      positive = turn right
jump [times]      crouch <seconds>      slide       airduck (jump then crouch, to go through a window)

## Action
emote hi|point|dance|lol        (short forms: hi, point, dance, lol)
sit chair | sit grass | lie | stand
say <text>                      chat message
title <text>                    big caption on screen (this screen only)
wait <seconds>

## Camera (never blocks: add "wait" to hold the shot)
cam front|back|left|right|side [distance] [height]   around the player, at its current facing
cam close | cam low | cam top | cam wide | cam first | cam inside (inside the house)
cam angle <degrees> [distance] [height]              compass position of the camera
cam at <x> <y> <z> [look <x> <y> <z>]                fixed camera; without "look" it tracks the player
cam move <x> <y> <z> <seconds>                       slide the camera smoothly
cam orbit <seconds> [degrees]                        circle the player (default 360)
cam zoom <distance> <seconds>
cam fov <20-100>      cam cut (next shot jumps)      cam reset (normal game camera)

## Blocks (1x1x1 wooden planks; the player walks closer by itself)
plank <x> <z> [y]           stacks on top when y is left out
plank front
wall <x1> <z1> <x2> <z2> [height]
tower <x> <z> <height>
stairs <x> <z> north|south|east|west <steps>
remove <x> <z> | remove front
undo                        removes every plank made by the Director

## World
time morning|day|afternoon|night     door open|close     bot on|off (test player)
basket take|drop                     parrot on|off       ui off|on (hide buttons for recording)

## Friend (second player, Marvin only)
Friends and the test player are simulated in this browser; everyone can see them.
friend on <name> | friend off
friend walk|run <x> <z> | friend face marvin|<place>
friend hi|dance|point|lol | friend say <text>
friend lie|sit|stand | friend parrot on

@<name> walk|face|chair <0-5>|hi|lol|sit|lie (specific friend; chair 2,3,4,5 = benches)
march <x> <z> <x> <z> ...   Marvin walks, all friends follow in a line

## Loop
repeat <n>
  ...
end

## Example
ui off
walk 0 3; face south
cam front 5; title Kumusta!; emote hi
cam orbit 4
&emote dance
wait 4
cam back 8 4; run tv; slide
cam reset

## Tips
- Leave about 6 free steps ahead before "slide".
- Place blocks away from where the player must walk later.
- "cam reset" at the end of a finished scene.
