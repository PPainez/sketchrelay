/* Doodle Dash word bank.
   Each category has easy / medium / hard lists. Add words freely: duplicates are removed automatically. */
window.WORDS = {
  animals: { label: 'Animals',
    easy: ['cat','dog','fish','bird','cow','pig','horse','duck','frog','snake','lion','tiger','bear','rabbit','mouse','monkey','elephant','giraffe','zebra','sheep','chicken','owl','shark','whale','turtle','snail','spider','bee','butterfly','ant','crab','octopus','penguin','fox','wolf','goat','deer','bat','dolphin','ladybug'],
    medium: ['kangaroo','koala','panda','hippo','rhino','camel','llama','squirrel','hedgehog','raccoon','skunk','beaver','otter','seal','walrus','flamingo','peacock','parrot','eagle','swan','crocodile','lizard','chameleon','jellyfish','starfish','seahorse','lobster','shrimp','squid','caterpillar','dragonfly','grasshopper','scorpion','worm','moose','donkey','puppy','kitten','hamster','goldfish','woodpecker','toucan','pelican','gorilla','cheetah','leopard','polar bear','bison','mole','hummingbird','mosquito','firefly','sloth','pufferfish','stingray'],
    hard: ['platypus','armadillo','anteater','narwhal','axolotl','chinchilla','meerkat','porcupine','orangutan','salamander','manta ray','hammerhead shark','praying mantis','centipede','vulture','komodo dragon','tadpole','lemur','iguana','wombat','emu','ostrich','pangolin','jackal','hyena','warthog','capybara','tapir','mongoose','barnacle','sea urchin','clownfish','piranha','blue whale','killer whale']
  },
  food: { label: 'Food & Drink',
    easy: ['apple','banana','pizza','cake','bread','egg','cheese','cookie','ice cream','burger','carrot','grapes','orange','lemon','strawberry','cherry','watermelon','corn','candy','milk','juice','sandwich','soup','rice','pie','donut','popcorn','pear','potato','tomato','hot dog','fries','chocolate','pancake','peach','pineapple','cupcake','lollipop','coffee','tea'],
    medium: ['spaghetti','taco','burrito','sushi','pretzel','waffle','bacon','sausage','omelette','salad','broccoli','mushroom','onion','garlic','pepper','cucumber','avocado','coconut','mango','kiwi','blueberry','raspberry','pumpkin','eggplant','lettuce','peanut','almond','honey','jam','butter','yogurt','cereal','muffin','croissant','bagel','noodles','dumpling','meatball','steak','chicken wing','milkshake','smoothie','lemonade','cotton candy','gummy bear','marshmallow','toast','nachos','cheesecake','birthday cake','french toast','fried egg','candy cane','popsicle','corn dog'],
    hard: ['lasagna','quesadilla','guacamole','kebab','ramen','dim sum','fortune cookie','gingerbread man','pomegranate','artichoke','asparagus','cauliflower','zucchini','brussels sprout','dragon fruit','cinnamon roll','macaron','tiramisu','fondue','paella','burrito bowl','spring roll','pickle','sundae','s\'mores','bubble tea','hot sauce','salt shaker','gumball machine','food truck']
  },
  household: { label: 'Around the House',
    easy: ['chair','table','bed','door','window','lamp','clock','cup','plate','fork','spoon','knife','pillow','blanket','sofa','tv','phone','key','box','book','candle','mirror','sink','bath','toilet','towel','soap','toothbrush','broom','bucket','mug','bowl','fridge','oven','stairs','fan','basket','vase','bell','balloon'],
    medium: ['toaster','microwave','blender','kettle','teapot','frying pan','ladder','doorbell','mailbox','curtains','carpet','bookshelf','wardrobe','drawer','hanger','iron','vacuum','washing machine','dishwasher','shower','bathtub','toilet paper','light bulb','remote control','alarm clock','calendar','picture frame','plant pot','trash can','mop','sponge','comb','hairbrush','hair dryer','scissors','tape','glue','envelope','stamp','wallet','umbrella','flashlight','candle holder','rocking chair','bunk bed','fireplace','chimney','keyhole','piggy bank','bubble bath'],
    hard: ['chandelier','thermostat','ceiling fan','smoke detector','extension cord','power outlet','coat rack','doormat','welcome mat','lava lamp','hourglass','grandfather clock','rolling pin','cheese grater','can opener','corkscrew','spatula','whisk','colander','ice cube tray','laundry basket','clothespin','hammock','bean bag','lampshade','dustpan','plunger','air freshener']
  },
  clothing: { label: 'Clothing',
    easy: ['hat','shirt','pants','shoe','sock','dress','skirt','jacket','coat','scarf','glove','boot','belt','tie','cap','crown','glasses','ring','necklace','watch','bag','button','pajamas','sweater','hoodie'],
    medium: ['sunglasses','sneakers','sandals','high heels','flip flops','mittens','earrings','bracelet','backpack','purse','bow tie','top hat','cowboy hat','helmet','apron','raincoat','swimsuit','shorts','jeans','overalls','vest','uniform','tuxedo','bathrobe','slippers','beanie','headband','zipper','pocket','suitcase'],
    hard: ['monocle','bow','tiara','cufflinks','suspenders','turtleneck','poncho','kimono','tutu','leotard','wetsuit','snorkel mask','ski goggles','beret','sombrero','fedora','visor','shoelace','name tag','wristband','lanyard','corset','cape','scuba suit']
  },
  nature: { label: 'Nature',
    easy: ['tree','flower','sun','moon','star','cloud','rain','snow','mountain','river','lake','sea','beach','rock','leaf','grass','rainbow','fire','island','sand','wave','forest','hill','sky','storm'],
    medium: ['volcano','waterfall','desert','cave','cactus','palm tree','mushroom','pine tree','sunflower','rose','tulip','daisy','lightning','tornado','snowflake','iceberg','glacier','canyon','cliff','swamp','pond','jungle','acorn','pinecone','seed','vine','log','stump','puddle','sunset','sunrise','meadow','coral reef','seashell','pebble','dandelion','four leaf clover','bamboo','oak tree','fog'],
    hard: ['avalanche','tsunami','earthquake','geyser','stalactite','oasis','quicksand','tide pool','northern lights','eclipse','meteor shower','hurricane','hailstorm','sand dune','lily pad','venus flytrap','bonsai','tumbleweed','driftwood','fossil','crystal','lava','marsh','fjord','archipelago','peninsula']
  },
  places: { label: 'Places & Buildings',
    easy: ['house','school','castle','farm','park','zoo','beach','shop','hospital','church','bridge','tower','tent','barn','igloo','garden','pool','city','road','street'],
    medium: ['lighthouse','windmill','skyscraper','airport','train station','bus stop','library','museum','stadium','cinema','theater','bakery','restaurant','hotel','prison','police station','fire station','gas station','supermarket','playground','treehouse','pyramid','temple','palace','cabin','cottage','apartment','garage','attic','basement','kitchen','bedroom','bathroom','classroom','office','factory','harbor','campsite','water park','haunted house'],
    hard: ['observatory','aquarium','bowling alley','laundromat','greenhouse','skate park','amusement park','ferris wheel','roller coaster','drive-in','parking lot','construction site','oil rig','dam','tunnel','pier','boardwalk','colosseum','great wall','eiffel tower','statue of liberty','leaning tower','big ben','stonehenge','space station','submarine base','mansion','motel','food court','escalator','elevator']
  },
  vehicles: { label: 'Vehicles',
    easy: ['car','bus','train','plane','boat','bike','truck','ship','rocket','taxi','tractor','helicopter','scooter','motorcycle','van'],
    medium: ['fire truck','ambulance','police car','school bus','sailboat','canoe','kayak','submarine','hot air balloon','skateboard','roller skates','wagon','sled','jeep','race car','limousine','garbage truck','cement mixer','bulldozer','crane','forklift','tank','yacht','ferry','cruise ship','jet ski','unicycle','tricycle','go kart','spaceship'],
    hard: ['monster truck','double decker bus','steam train','cable car','gondola','blimp','zeppelin','hovercraft','glider','parachute','paraglider','segway','rickshaw','tugboat','pirate ship','canoe paddle','snowmobile','dune buggy','tow truck','ice cream truck','camper van','lunar rover','space shuttle','drone','jetpack','bobsled','surfboard','wheelbarrow']
  },
  sports: { label: 'Sports & Games',
    easy: ['ball','soccer','basketball','tennis','golf','swimming','running','football','baseball','bowling','boxing','skiing','surfing','dice','kite','yoyo','chess','cards','puzzle','trophy','medal','goal','bat','net','whistle'],
    medium: ['volleyball','hockey','skating','skateboarding','snowboarding','karate','wrestling','fencing','archery','cycling','gymnastics','diving','fishing','hiking','climbing','camping','dodgeball','ping pong','badminton','cricket','rugby','darts','pool table','jump rope','hula hoop','frisbee','trampoline','tug of war','hide and seek','hopscotch','referee','scoreboard','finish line','dumbbell','treadmill'],
    hard: ['bungee jumping','skydiving','pole vault','high jump','long jump','javelin','discus','hurdles','marathon','triathlon','water polo','synchronized swimming','figure skating','curling','lacrosse','polo','rock paper scissors','tic tac toe','checkers','dominoes','jenga','marbles','pinball','arcade','slot machine','air hockey','foosball','limbo','sack race','cartwheel','handstand','somersault']
  },
  jobs: { label: 'Jobs & People',
    easy: ['doctor','nurse','teacher','farmer','chef','police','firefighter','pilot','king','queen','baby','clown','pirate','robot','ghost','cowboy','artist','singer','dancer','student'],
    medium: ['astronaut','scientist','dentist','mechanic','plumber','builder','painter','photographer','waiter','cashier','lifeguard','mail carrier','judge','lawyer','soldier','sailor','captain','detective','spy','magician','juggler','mermaid','knight','prince','princess','ninja','zombie','vampire','witch','wizard','superhero','grandma','grandpa','twins','bride','groom','referee','coach','DJ','gamer'],
    hard: ['archaeologist','astronomer','beekeeper','blacksmith','butcher','carpenter','electrician','florist','gardener','hairdresser','janitor','librarian','locksmith','lumberjack','miner','paramedic','pharmacist','surgeon','veterinarian','zookeeper','ventriloquist','acrobat','mime','scarecrow','snowman','cheerleader','conductor','tour guide','barista','sculptor','news reporter','weather forecaster']
  },
  body: { label: 'Body',
    easy: ['eye','ear','nose','mouth','hand','foot','leg','arm','head','hair','tooth','finger','toe','knee','face','heart','brain','bone','lips','tongue'],
    medium: ['elbow','shoulder','neck','chin','cheek','eyebrow','eyelash','beard','mustache','skeleton','skull','muscle','stomach','thumb','fingernail','footprint','fingerprint','belly button','wrist','ankle','heel','forehead','freckles','dimple','ponytail'],
    hard: ['lungs','rib cage','spine','kidney','liver','tonsils','wisdom tooth','goosebumps','hiccup','sneeze','yawn','wink','fist bump','high five','braces','pigtails','mohawk','bald','tattoo','wrinkle']
  },
  music: { label: 'Music',
    easy: ['guitar','drum','piano','violin','trumpet','flute','microphone','radio','song','music','bell','whistle','headphones','speaker','harp'],
    medium: ['saxophone','trombone','tuba','clarinet','cello','banjo','ukulele','harmonica','accordion','xylophone','tambourine','maracas','triangle','keyboard','music note','record player','concert','band','choir','orchestra','karaoke','boombox','metronome','drumsticks','guitar pick'],
    hard: ['bagpipes','didgeridoo','gong','cymbal','bongo','harpsichord','synthesizer','treble clef','sheet music','conductor baton','music box','jukebox','cassette tape','vinyl record','turntable','air guitar','mosh pit','encore','headbanging','beatbox']
  },
  tech: { label: 'Technology',
    easy: ['computer','laptop','phone','camera','robot','tv','game','mouse','keyboard','battery','wifi','email','video','printer','tablet'],
    medium: ['smartphone','smartwatch','headset','controller','joystick','charger','cable','usb stick','hard drive','satellite','antenna','calculator','webcam','selfie','emoji','password','download','upload','loading bar','touchscreen','vr headset','3d printer','robot arm','video call','game console'],
    hard: ['circuit board','microchip','motherboard','server room','firewall','virus','bug','hacker','qr code','barcode','bluetooth','cloud storage','pixel','glitch','blue screen','error message','captcha','pop-up ad','screenshot','podcast','livestream','hashtag','meme','algorithm','solar panel','wind turbine','electric car','power bank','floppy disk']
  },
  fantasy: { label: 'Fantasy & Myth',
    easy: ['dragon','unicorn','fairy','wizard','witch','ghost','monster','alien','castle','magic','crown','sword','shield','giant','troll'],
    medium: ['mermaid','vampire','werewolf','zombie','mummy','goblin','elf','dwarf','genie','pegasus','phoenix','cyclops','centaur','ogre','gnome','magic wand','spell book','potion','crystal ball','treasure chest','treasure map','haunted castle','flying carpet','magic lamp','broomstick','cauldron','skeleton','pumpkin head','robot dog','ufo'],
    hard: ['minotaur','medusa','kraken','yeti','bigfoot','loch ness monster','sphinx','griffin','hydra','leprechaun','pot of gold','tooth fairy','grim reaper','headless horseman','time machine','portal','invisibility cloak','force field','teleporter','shapeshifter','sea serpent','golem','banshee','chimera','fairy ring','enchanted forest']
  },
  holidays: { label: 'Holidays & Parties',
    easy: ['gift','party','balloon','cake','candle','santa','snowman','pumpkin','egg','heart','fireworks','hat','card','bow','star'],
    medium: ['christmas tree','reindeer','stocking','ornament','wreath','gingerbread house','easter bunny','easter egg','jack-o-lantern','costume','candy corn','trick or treat','valentine','cupid','confetti','party hat','pinata','birthday','wedding','graduation','new year','countdown','parade','barbecue','picnic','sleepover','campfire','marshmallow roast','snowball fight','gift wrap'],
    hard: ['mistletoe','nutcracker','advent calendar','menorah','dreidel','lantern festival','dragon dance','fortune teller','haunted hayride','corn maze','egg hunt','party popper','surprise party','toast','bouquet toss','limbo contest','talent show','costume party','gingerbread man','sparkler','firecracker','float','harvest','thanksgiving turkey']
  },
  actions: { label: 'Actions',
    easy: ['run','jump','swim','sleep','eat','drink','dance','sing','cry','laugh','read','write','walk','fly','sit','throw','kick','climb','fall','wave','hug','kiss','cook','paint','fish'],
    medium: ['juggle','sneeze','yawn','whisper','shout','clap','skip','crawl','dive','surf','ski','skate','bake','sweep','knock','knit','sew','dig','fight','chase','hide','search','snore','wink','point','pray','vote','race','push','pull','lift','carry','catch','pour','slice','stir','tickle','kneel','shrug','salute'],
    hard: ['meditate','sleepwalk','daydream','eavesdrop','procrastinate','brainstorm','tiptoe','moonwalk','breakdance','headstand','backflip','sunbathe','window shopping','high five','fist bump','stargazing','birdwatching','hitchhike','photobomb','sleep talk','binge watch','facepalm','sneak','stumble','shiver','gargle','juggle fire','shake hands','arm wrestle']
  },
  school: { label: 'School & Office',
    easy: ['pen','pencil','book','paper','desk','bag','ruler','eraser','glue','map','clock','globe','bell','bus','test'],
    medium: ['backpack','notebook','crayon','marker','highlighter','paint brush','calculator','stapler','paper clip','sticky note','whiteboard','chalkboard','chalk','locker','homework','report card','diploma','graduation cap','lunch box','school bus','microscope','telescope','magnifying glass','binder','folder','sharpener','compass','protractor','computer lab','spelling bee'],
    hard: ['periodic table','science fair','field trip','detention','hall pass','principal','cafeteria','recess','gym class','pop quiz','dictionary','encyclopedia','bookmark','library card','typewriter','fax machine','filing cabinet','office chair','coffee break','meeting','presentation','pie chart','bar graph','deadline','water cooler','name badge','paper shredder']
  },
  tools: { label: 'Tools',
    easy: ['hammer','saw','nail','screw','axe','shovel','rope','chain','ladder','lock','key','wheel','magnet','brush','bucket'],
    medium: ['screwdriver','wrench','pliers','drill','tape measure','toolbox','paint roller','rake','hoe','pitchfork','lawn mower','hose','watering can','sprinkler','padlock','chainsaw','crowbar','flashlight','lantern','compass','binoculars','fishing rod','net','anchor','pulley'],
    hard: ['sledgehammer','jackhammer','spirit level','sandpaper','vise','anvil','chisel','tweezers','stethoscope','thermometer','syringe','bandage','crutches','wheelchair','magnifier','safety goggles','hard hat','duct tape','zip tie','bolt cutter','fire extinguisher','first aid kit','sundial','scales','metal detector']
  },
  toys: { label: 'Toys & Hobbies',
    easy: ['doll','teddy bear','ball','kite','yoyo','robot','blocks','car','train','puzzle','drum','balloon','crayons','bubbles','slide','swing'],
    medium: ['lego','rubik\'s cube','action figure','dollhouse','rocking horse','jack in the box','slinky','spinning top','water gun','toy soldier','board game','playing cards','stuffed animal','sandcastle','sandbox','seesaw','merry go round','jigsaw puzzle','marble','kaleidoscope','paper airplane','origami','snow globe','magic trick','pogo stick'],
    hard: ['model train','remote control car','yo-yo trick','fidget spinner','bubble wrap','play dough','finger painting','scrapbook','stamp collection','knitting needles','pottery wheel','telescope','birdhouse','ant farm','chemistry set','coloring book','sticker book','treasure hunt','escape room','water balloon','pillow fort','cardboard box','sock puppet','puppet show']
  },
  space: { label: 'Space & Science',
    easy: ['sun','moon','star','planet','rocket','alien','earth','comet','ufo','astronaut'],
    medium: ['saturn','mars','galaxy','black hole','telescope','satellite','space suit','meteor','asteroid','constellation','solar system','crater','moon landing','shooting star','orbit','magnet','atom','dna','microscope','test tube','beaker','robot','lab coat','volcano experiment','rainbow prism'],
    hard: ['big bang','supernova','nebula','wormhole','milky way','big dipper','space station','gravity','telescope lens','light year','eclipse','zero gravity','mars rover','dinosaur fossil','t-rex','skeleton','volt','lightning rod','petri dish','bunsen burner','periodic table','molecule','evolution','tectonic plates','magnifying glass']
  },
  weather: { label: 'Weather',
    easy: ['sun','rain','snow','wind','cloud','storm','rainbow','fog','ice','hot','cold'],
    medium: ['thunder','lightning','tornado','hurricane','blizzard','hail','sleet','drizzle','heatwave','umbrella','raincoat','snowman','snowflake','icicle','weather vane','windsock','puddle','sunburn','frostbite','flood'],
    hard: ['thermometer','barometer','forecast','monsoon','dust storm','dew','mist','frost','drought','climate change','rain gauge','storm chaser','snow plow','ice storm','heat lightning']
  },
  feelings: { label: 'Feelings & Ideas',
    easy: ['happy','sad','angry','love','scared','tired','sick','hungry','cold','surprised'],
    medium: ['bored','excited','nervous','confused','jealous','proud','shy','lonely','sleepy','dizzy','silly','brave','calm','grumpy','lazy','friendship','dream','idea','secret','luck'],
    hard: ['embarrassed','frustrated','curious','guilty','relieved','homesick','hangry','awkward','nostalgia','freedom','peace','time','silence','gravity','echo','shadow','reflection','memory','imagination','deja vu']
  },
  everyday: { label: 'Everyday Things',
    easy: ['flag','map','money','coin','ticket','letter','gift box','paint','ladder','fence','gate','wall','roof','pipe','wire','sign','arrow','tire','bench','bottle','jar','can','lid','straw','napkin','tissue','plug','button','string','sticker'],
    medium: ['traffic light','stop sign','street lamp','fire hydrant','manhole','crosswalk','vending machine','shopping cart','price tag','receipt','credit card','cash register','parking meter','phone booth','postcard','newspaper','magazine','comic book','billboard','road sign','speed bump','toll booth','sandbag','birdcage','dog bowl','leash','collar','fish tank','cat tree','scratching post','wind chime','mailman bag','lunch tray','soda can','water bottle','plastic bag','paper bag','name tag','house key','car key'],
    hard: ['revolving door','turnstile','conveyor belt','vending claw machine','ticket stub','lost and found','lost sock','bubble gum','chewing gum under desk','spilled coffee','broken mirror','tangled cables','traffic jam','long line','power outage','flat tire','dead battery','overflowing trash','squeaky door','leaky faucet','cracked phone screen','wet floor sign','out of order','do not disturb sign']
  },
  shapes: { label: 'Shapes & Symbols',
    easy: ['circle','square','triangle','heart','star','line','dot','cross','arrow','smiley face','moon shape','zigzag','spiral','oval','check mark'],
    medium: ['diamond','hexagon','pentagon','rectangle','cube','pyramid shape','cylinder','cone','sphere','question mark','exclamation mark','plus sign','dollar sign','peace sign','recycling symbol','infinity','yin yang','lightning bolt','music symbol','hashtag symbol','at sign','percent sign','thumbs up','ok hand','crossed fingers'],
    hard: ['octagon','crescent','parallelogram','trapezoid','venn diagram','maze','labyrinth','optical illusion','barcode stripes','polka dots','checkerboard','plaid','tie dye','camouflage','fractal','knot','braid','ripple','silhouette','pattern']
  },
  phrases: { label: 'Phrases (tricky)',
    easy: ['sun hat','ice cube','fire alarm','rain boots','snow day','bus driver','bird nest','fish bowl','dog house','cat nap'],
    medium: ['couch potato','night owl','hot potato','brain freeze','bookworm','lady bug','butterfingers','early bird','top dog','big cheese','piece of cake','cold feet','sweet tooth','green thumb','hot dog stand','road trip','tree hugger','beach day','sleep in','pet rock'],
    hard: ['raining cats and dogs','break a leg','spill the beans','under the weather','elephant in the room','tip of the iceberg','once in a blue moon','cat got your tongue','cry over spilled milk','hit the sack','bite the bullet','walk on eggshells','kill two birds with one stone','the ball is in your court','a penny for your thoughts','time flies','head in the clouds','apple of my eye','when pigs fly','let the cat out of the bag','burn the midnight oil','cool as a cucumber','the early bird gets the worm']
  }
};
