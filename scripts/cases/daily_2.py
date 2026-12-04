# Source text for daily case #8 onward. Run scripts/cases/build_daily.py to turn
# these into src/content/cases/daily-NNN.json. Same format as daily_1.py:
# each question is (key, prompt, [correct option, wrong options...], [(type, text) for A, B, C, D]).

CASES = []

CASES.append({'publish_date': '2026-12-10',
 'title': 'The Retiree Heist',
 'difficulty': 2,
 'search_terms': ['Hatton Garden',
                  'London',
                  '2015',
                  'Easter',
                  'Brian Reader',
                  'Terry Perkins',
                  'John Collins',
                  'Danny Jones',
                  'Carl Wood',
                  'Hugh Doyle',
                  'Basil',
                  'Michael Seed',
                  'Flying Squad',
                  'Hilti',
                  'Diamond Wheezes',
                  'Bad Grandpas',
                  'Mercedes'],
 'questions': [('what',
                'What happened?',
                ['Safe deposit burglary', 'Bank robbery', 'Art theft', 'Insurance fraud'],
                [('report', 'Nobody realised anything was wrong until staff came back after a long holiday weekend.'),
                 ('observation', 'Small metal boxes lay pried open and empty across the floor of a basement room.'),
                 ('detail',
                  'The people who rented the boxes were mostly jewellers and gem dealers from the same street.'),
                 ('detail',
                  'Nothing upstairs was touched. The thieves went straight for what customers had locked away '
                  'underground.')]),
               ('who',
                'Who did it?',
                ['A gang of older career criminals',
                 'An insider employee',
                 'A lone teenager',
                 'A corrupt security guard'],
                [('report', 'Whoever did it was patient. They worked through the night and came back a second time.'),
                 ('witness',
                  'Grainy camera footage showed several men moving slowly, one of them struggling with the stairs.'),
                 ('detail', 'More than one of the suspects was already old enough to collect a state pension.'),
                 ('detail',
                  'Between them, the crew had decades of earlier convictions for safe-breaking and robbery.')]),
               ('how',
                'How did they pull it off?',
                ['Drilled through the vault wall',
                 'Picked the vault lock',
                 'Posed as police officers',
                 'Tunnelled in from next door'],
                [('report', 'The vault door itself showed no sign of being forced.'),
                 ('observation', 'Dust and chunks of concrete covered the floor inside the vault.'),
                 ('detail',
                  'Investigators found neat round holes, each about the size of a dinner plate, through half a metre '
                  'of reinforced concrete.'),
                 ('detail',
                  'The gang had used a heavy diamond-tipped core drill, the kind builders hire for big jobs.')]),
               ('caught',
                'How were they caught?',
                ['The getaway car', 'Pawning a stolen ring', 'A paid informant', 'Fingerprints on a tool'],
                [('report', 'The gang was careful inside the building and left almost no forensic trace.'),
                 ('detail', 'Detectives spent weeks going through street and traffic camera footage.'),
                 ('detail', 'One vehicle kept turning up near the scene that weekend.'),
                 ('detail',
                  'Police traced a distinctive white car back to one of the men, then hid listening devices in '
                  'it.')])],
 'case_file': {'headline': 'The Hatton Garden Job, London, 2015',
               'story': 'Over the Easter weekend of 2015, a gang of mostly older men broke into a safe deposit '
                        "company beneath London's jewellery quarter, Hatton Garden. They climbed down a lift shaft, "
                        "then spent hours drilling through the vault's concrete wall. Their first night ended in "
                        'failure when a cabinet behind the wall would not move, so they came back and finished the '
                        'job, emptying dozens of boxes of gems, gold and cash. The haul was later estimated at '
                        'around £14 million. Police from the Flying Squad pieced the gang together from camera '
                        'footage, tracing a white Mercedes to one of them, then bugged their cars and a pub to '
                        'record them talking about the job. Most of the men were in their sixties and seventies. One '
                        'gang member, known only as "Basil", stayed free for years.',
               'what_next': 'Most of the gang were jailed in 2016 for up to seven years. "Basil" was caught in 2018 '
                            'and convicted in 2019. Much of the haul was never found.',
               'sources': [{'title': 'Wikipedia: Hatton Garden safe deposit burglary',
                            'url': 'https://en.wikipedia.org/wiki/Hatton_Garden_safe_deposit_burglary'},
                           {'title': "ITV News: The story behind the Hatton Garden gang's alarm man, Basil",
                            'url': 'https://www.itv.com/news/2019-03-15/alarm-man-basils-journey-to-join-hatton-garden-gang'},
                           {'title': "HuffPost UK: 'Basil' jailed for 10 years over Hatton Garden heist",
                            'url': 'https://www.huffingtonpost.co.uk/entry/michael-seed-sentenced_uk_5c8bbc5de4b03e83bdc03b07'}]}})
