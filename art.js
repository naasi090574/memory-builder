const svg=(body,w=100,h=100)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'">'+body+'</svg>')
const path=(d,c)=>'<path d="'+d+'" fill="'+c+'"/>', dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>'
const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
const pine=(x,y,s,c)=>'<g transform="translate('+x+' '+y+') scale('+s+')">'+path('M-4 0h8v-80h-8','#805035')+path('M0 -155L-31 -97H-20L-45 -59H-29L-57 -19Q0 -5 57 -19L29 -59H45L20 -97H31Z',c)+'</g>'
const landscape=svg(`<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#83d8f6"/><stop offset=".55" stop-color="#fffad5"/></linearGradient></defs><rect width="960" height="540" fill="url(#sky)"/>`+
dot(749,90,65,'#ffffff38')+dot(749,90,47,'#ffe286')+
repeat(4,i=>'<g transform="translate('+[54,321,580,843][i]+' '+[77,139,57,113][i]+')" fill="#fffef0"><rect width="132" height="23" rx="12"/><circle cx="43" r="20"/><circle cx="76" cy="-8" r="31"/><circle cx="106" r="16"/></g>')+
path('M0 204Q134 95 258 201T527 185T836 181L960 150V540H0','#8fcfc1')+
repeat(24,i=>pine(i*43,295,.55+(i*7%11)/22,'#60b59e'))+
path('M0 220Q230 310 500 241T960 234V540H0','#bada73')+
pine(63,330,2.1,'#247e71')+pine(156,307,1.22,'#389e79')+pine(895,321,2.05,'#247e71')+pine(799,298,1.17,'#3e9973')+
path('M0 320Q285 213 550 294T960 279V540H0','#91ce67')+
path('M0 375Q450 282 960 362V540H0','#73be64')+
repeat(62,i=>{let x=i*157%960,y=320+i*47%220;return dot(x,y,5,i%2?'#fffbd1':'#ffce4d')+dot(x+5,y+5,3,'#fff')})+
repeat(20,i=>dot(i*52,558-i*31%29,38+i%4*6,i%2?'#33976a':'#48aa64')),960,540)
const fox=svg(path('M57 89Q98 98 96 48Q71 56 70 71L57 73','#ea6029')+path('M95 66L88 63L86 69L78 60L96 48Z','#fff2d6')+
path('M29 91Q26 50 48 52Q69 51 68 91Z','#ff872d')+dot(48,80,12,'#fff3da')+
path('M14 38L11 3Q13 0 34 15Q48 11 61 15Q83 -2 85 4L82 39Q93 67 48 67Q4 67 14 38','#ff872d')+
path('M18 13L29 19L19 28M78 12L77 28L67 19','#9a382a')+
path('M12 41Q32 37 48 53Q64 37 84 41Q82 66 48 66Q14 66 12 41','#fff3da')+
dot(31,39,3.8,'#412736')+dot(65,39,3.8,'#412736')+dot(30,38,1,'white')+dot(64,38,1,'white')+
path('M42 49Q48 46 54 49Q48 60 42 49','#412736')+dot(23,47,3,'#ffb093')+dot(73,47,3,'#ffb093')+
path('M27 62Q48 69 68 62L69 70L60 72L69 82L58 85L52 73L27 70Z','#20889c')+dot(34,90,7,'#713632')+dot(61,90,7,'#713632'))
const star=svg(path('M50 4L65 33L98 38L74 61L79 95L50 79L21 95L26 61L2 38L35 33Z','#ffb020')+path('M50 9L63 36L92 40L70 58L75 86L50 72L25 86L30 58L8 40L37 36Z','#ffe750')+dot(44,32,5,'#fff9b0'))
const pictures=[
svg(path('M38 43H62L69 78Q70 97 50 96Q30 97 31 78Z','#f4c996')+path('M40 56H57L61 80Q57 93 39 86Z','#fff1ce')+path('M5 51C8 -8 91 -8 95 51Q96 65 50 61Q3 65 5 51','#ed4940')+dot(29,35,9,'white')+dot(59,21,7,'white')+dot(71,44,10,'white')),
svg('<g transform="rotate(32 50 50)">'+path('M44 21L46 4H54V21','#643519')+path('M18 36Q13 81 50 96Q87 81 82 36','#de802d')+path('M28 43Q29 73 47 80L40 44','#ffbc57')+path('M10 40Q10 13 50 13Q90 13 90 40Q90 52 50 52Q10 52 10 40','#85452a')+repeat(5,i=>dot(23+i*13,33+i%2*6,4,'#bc7340'))+'</g>'),
svg(path('M50 44Q46 10 11 8Q16 40 50 44M50 44Q52 4 93 8Q84 39 50 44','#59ac45')+[ [32,56],[68,56],[50,76]].map(([x,y])=>dot(x,y,21,'#495bc5')+dot(x-3,y-4,17,'#677df3')+dot(x-8,y-9,5,'#afccff')).join('')),
svg(path('M12 84Q14 55 35 48L4 25L32 29L42 4L55 31L89 13L78 43L98 54L73 65L86 87L45 80L33 69Z','#ffad19')+'<path d="M12 92L68 38M42 62L41 35M42 62L68 61" stroke="#cf6420" stroke-width="6" stroke-linecap="round"/>')]
const lights=svg('<path d="M0 10Q200 150 400 10" fill="none" stroke="#37654c" stroke-width="4"/>'+repeat(13,i=>dot(8+i*32,80-66*((i-6)/6)**2,10,['#ff526c','#fff36a','#67ffff'][i%3])),400,100)
