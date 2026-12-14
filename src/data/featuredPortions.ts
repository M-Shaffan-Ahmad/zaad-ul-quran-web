export interface FeaturedPortionInfo {
  titleRo?: string;
  summaryRo: string;
}

/**
 * Curated Roman Urdu thematic summaries for all 43 Featured Surahs
 * (Al-Fatiha, Al-Kahf, Ya-Sin, Ar-Rahman, Al-Waqi'ah, Al-Mulk, and all of
 * Juz Amma 78-114), plus Al-Baqarah's opening three portions.
 * Multi-portion Surahs also carry a concise topic label (`titleRo`);
 * single-portion Surahs omit `titleRo` because the Surah name is the title.
 * Keys: `${surahId}:${rukuNo}`.
 */
export const FEATURED_PORTIONS: Record<string, FeaturedPortionInfo> = {
  '1:1': {
    summaryRo:
      'Surah Al-Fatiha poore Quran ka nichor hai—Allah ki taarif, uski behad rehmat, sirf usi ki ibadat aur madad ka wada, aur seedhe raaste (Siraat-e-Mustaqeem) ki rozana dua.',
  },
  // Al-Baqarah (2) — opening 3 Rukus
  '2:1': {
    titleRo: 'Muttaqin ki Sifaat',
    summaryRo:
      'Al-Baqarah ki ibtida Quran ki hidayat aur muttaqin ke usoolon se hoti hai—ghaib par imaan, namaz aur Allah ke diye se kharch. Saath hi zid aur inkar wale dilon ka haal samne aata hai.',
  },
  '2:2': {
    titleRo: 'Imaan, Inkaar aur Nifaq',
    summaryRo:
      'Kuch log dil se imaan late hain, kuch inkar par adam jate hain, aur kuch munafiq sirf zubani daawa karte hain. Allah ke diye, roshni aur toofan ki misalein nifaq ke andhere ko wazeh karti hain.',
  },
  '2:3': {
    titleRo: 'Tawheed ki Dawat',
    summaryRo:
      'Insan ko apne Khaaliq aur Maalik ki ibadat ka hukm diya gaya. Quran ki ilmi aur roohani daleel, usse milne wali hidayat, aur imaan wale aur inkar karne walon ke anjaam ka zikr tawheed ko zindagi ka markaz banata hai.',
  },
  // Al-Kahf (18) — 12 Rukus
  '18:1': {
    titleRo: 'Kitaab-e-Haq aur Ashab-e-Kahf',
    summaryRo:
      'Allah ne seedha aur be-aib Quran naazil kiya aur shirk walon ko khabardaar kiya. Yahin se Ashab-e-Kahf ki kahani shuru hoti hai—woh nojawan jinhon ne bheed ke khilaf khade hokar sirf ek Rab par yaqeen rakha.',
  },
  '18:2': {
    titleRo: 'Ashab-e-Kahf ki Isteqamat',
    summaryRo:
      'Jab shehar mein shirk aam ho gaya to un nojawanon ne himmat se kaha hamara Rab sirf aasmaan o zamiin ka Maalik hai. Allah ne unke dilon ko mazboot kiya aur ghaar mein rehmat ki chhaon de di.',
  },
  '18:3': {
    titleRo: 'Ghaar se Bedaari',
    summaryRo:
      'Sadiyon ki neend ke baad woh jaage to laga shayad ek din ya kuch ghante soye hain. Unka raaz khula taake logon ko yaqeen aa jaye ke Qiyamat aur Allah ka waada bilkul haq hai.',
  },
  '18:4': {
    titleRo: 'InshaAllah aur Nek Sohbat',
    summaryRo:
      'Kal ke kisi bhi irade par "InshaAllah" kehne ka usool sikhaya gaya. Aur Nabi ﷺ ko hidayat mili ke dikhawe walon ke peeche na bhaagein balki Allah ko subah-shaam yaad karne wale saadgi pasand logon ke saath rahein.',
  },
  '18:5': {
    titleRo: 'Do Baaghon ki Misaal',
    summaryRo:
      'Ek ameer shakhs apne do baaghon par itra gaya aur socha yeh kabhi khatam nahi honge. Uske saathi ne samjhaya ke har ne’mat par "MashaAllah" kaho—akhirkaar takabbur wale ke baagh ek raat mein tabah ho gaye.',
  },
  '18:6': {
    titleRo: 'Duniya ki Haqeeqat',
    summaryRo:
      'Duniya ki chamak waqti hai—jaise barish se haryali aaye aur phir hawa use uda le jaye. Maal aur aulaad sirf zeenat hain; hamesha rehne wali cheez "Baaqiyaat-us-Saalihaat" yaani nek amaal hain.',
  },
  '18:7': {
    titleRo: 'Iblees ka Takabbur',
    summaryRo:
      'Jab farishton ko sajda karne ka hukm hua to Iblees ne takabbur mein na-farmani ki. Allah poochta hai kya tum mujhe chhod kar apne khule dushman aur uski nasal ko dost banate ho?',
  },
  '18:8': {
    titleRo: 'Quran ki Misaalein aur Mohlat',
    summaryRo:
      'Quran mein har tarah ki misaal samjha di gayi magar insan be-jaa behas sab se zyada karta hai. Allah foran saza nahi deta balki uski rehmat logon ko sudharne ka poora mauqa deti hai.',
  },
  '18:9': {
    titleRo: 'Musa aur Khidr ka Safar',
    summaryRo:
      'Hazrat Musa (AS) ilm seekhne ke liye lamba safar karke Khidr (AS) ke paas pahunche. Shart yeh thi ke jab tak woh khud na batayein, beech mein sawal nahi karna.',
  },
  '18:10': {
    titleRo: 'Teen Waqiaat ki Hikmat',
    summaryRo:
      'Kashti mein surakh, ek ladke ki jaan, aur bina ujrat deewar banana—jo dekhne mein samajh se bahar tha, uske peeche Allah ki hikmat aur raham chhupa tha. Har mushkil mein chhupi bhalai par bharosa rakho.',
  },
  '18:11': {
    titleRo: 'Zulqarnain aur Yajooj-Majooj',
    summaryRo:
      'Zulqarnain ko taaqat mili to unhon ne zulm ke bajaye insaaf kiya aur kamzoron ki hifazat ke liye mazboot deewar banayi—magar uski nisbat apni taraf nahi ki, kaha "yeh mere Rab ki rehmat hai."',
  },
  '18:12': {
    titleRo: 'Amaal ka Ghaata aur Kalimaat-e-Ilahi',
    summaryRo:
      'Sab se zyada ghaate mein woh hain jo ghalat kaam karke samjhein ke woh bahut nek kaam kar rahe hain. End mein tawheed aur aakhirat ki umeed: agar samundar siyaahi ban jayein tab bhi Rab ke kalimaat khatam na hon.',
  },

  // Ya-Sin (36) — 5 Rukus
  '36:1': {
    titleRo: 'Hikmat wala Quran',
    summaryRo:
      'Quran ki qasam ke aap ﷺ seedhe raaste par hain. Jo log zid aur takabbur mein apni aankhon par parda daal lein unhe naseehat asar nahi karti; asal faida use hota hai jo chhup kar bhi Rab se darta hai.',
  },
  '36:2': {
    titleRo: 'Basti ke Teen Rasool',
    summaryRo:
      'Ek basti ne teen rasoolon ko jhutlaya to shehar ke door kone se ek aam magar himmati shakhs daudta aaya aur qaum ko sachai qubool karne ki dawat di—aur shahadat ke baad seedha Jannat pahuncha.',
  },
  '36:3': {
    titleRo: 'Qudrat ki Nishaaniyan',
    summaryRo:
      'Banjar zamiin se anaj ugana, raat-din ka badalna, aur suraj-chaand ka apne madar mein chalna—har cheez Allah ke behtareen nizaam aur dobara zinda karne ki qudrat ka saboot hai.',
  },
  '36:4': {
    titleRo: 'Nafkh-e-Soor aur Hisaab',
    summaryRo:
      'Ek awaaz par sab qabron se uth khade honge. Jannat walon ko "Salaam" ki khushkhabri milegi, jabki mujrimon ke munh band aur unke apne haath-paon gawaahi denge.',
  },
  '36:5': {
    titleRo: 'Takhleeq aur Kun Fayakun',
    summaryRo:
      'Nabi ﷺ shair nahi hain; Quran aql walon ke liye khuli roshni hai. Jab insan apni haddiyan dekh kar shak kare ke kaun zinda karega, to jawab aata hai: Jisne pehli baar banaya woh "Ho ja" kehte hi sab kar sakta hai.',
  },

  // Ar-Rahman (55) — 3 Rukus
  '55:1': {
    titleRo: 'Quran, Bayaan aur Meezan',
    summaryRo:
      'Allah ne pehle apni sifat Ar-Rahman bayan ki, phir Quran aur bolne-samajhne ki taaqat ka zikr kiya. Aasmaan ka tawaazun (Meezan) qaim hai taake tum bhi insaaf aur tawaazun na bigado.',
  },
  '55:2': {
    titleRo: 'Fana aur Baqa-e-Ilahi',
    summaryRo:
      '"Kullu man alaiha faan"—zamiin par har cheez khatam hone wali hai, sirf tumhare Rab ki izzat-o-jalal wali zaat hamesha rahegi. Mujrimon ko unke chehre aur peshani se pehchana jayega.',
  },
  '55:3': {
    titleRo: 'Baaghaat-e-Jannat',
    summaryRo:
      'Jo apne Rab ke saamne khade hone se dara uske liye behne wale chashme, mewe, aur sukoon ke baghaat hain. Akhir mein sawaal bar-bar goonjta hai: "Tum apne Rab ki kaun-kaun si ne’maton ko jhutlaoge?"',
  },

  // Al-Waqi'ah (56) — 3 Rukus
  '56:1': {
    titleRo: 'Waqi’ah aur Teen Giroh',
    summaryRo:
      'Jab Waqi’ah barpa hogi to insaniyat teen hisson mein bat jayegi: sab se aage badhne wale (Muqarrabuun), daayein haath wale khush-naseeb, aur baayein haath wale bad-naseeb.',
  },
  '56:2': {
    titleRo: 'Takhleeq ki Nishaaniyan',
    summaryRo:
      'Baayein haath walon ka anjaam sunane ke baad Allah rozmarra ki 4 cheezon par sochne ko kehta hai: tumhari takhleeq, ugaaye hue paudhe, peene ka meetha paani, aur jalane wali aag.',
  },
  '56:3': {
    titleRo: 'Azmat-e-Quran aur Aakhri Lamha',
    summaryRo:
      'Yeh ek baa-izzat Quran hai jo mahfooz kitaab mein hai. Jab rooh gale tak aa jaye tab koi dost ya rishtedar use wapas nahi la sakta—us waqt har shakhs apne asal maqaam par pahunch jata hai.',
  },

  // Al-Mulk (67) — 2 Rukus
  '67:1': {
    titleRo: 'Baadshahi aur Aazmaish',
    summaryRo:
      'Surah Al-Mulk (jo qabr ke azaab se bachati hai) batati hai ke zindagi-maut isliye bani taake dekha jaye kaun sab se behtar amal karta hai. Saat aasmaanon ki takhleeq mein kahin koi kami ya be-tartibi nazar nahi aati.',
  },
  '67:2': {
    titleRo: 'Zamiin aur Rehmat ki Nishaaniyan',
    summaryRo:
      'Allah ne zamiin ko chalne ke liye narm banaya, hawa mein parindon ko thaama. Agar kal ko tumhara saaf paani zamiin mein dhans jaye to Rehman ke siwa kaun wapas layega? Sirf usi par bharosa karo.',
  },

  // Juz Amma (78–114)
  '78:1': {
    titleRo: 'Naba-e-Azeem aur Nishaaniyan',
    summaryRo:
      'Log Qiyamat par behas kar rahe hain, jabki pahad mekhon ki tarah, neend sukoon, raat parda, aur barish zindagi ka zariya banakar Allah ne apni qudrat saamne rakh di.',
  },
  '78:2': {
    titleRo: 'Muttaqin ki Kamyabi',
    summaryRo:
      'Jis din har kisi ka hisaab khulega, parhezgaron ko kamyabi aur baghaat milenge, aur inkaar karne wala pachtakar kahega: "Kaash main sirf mitti hota."',
  },
  '79:1': {
    titleRo: 'Farishton ki Qasam aur Firaun',
    summaryRo:
      'Sakhti aur narmi se rooh nikaalne wale farishton ki qasam. Musa (AS) ne Firaun ko narmi se samjhaya magar usne khud ko sab se bada rab keh kar tabahi bulayi.',
  },
  '79:2': {
    titleRo: 'Aasmaan ki Takhleeq aur Nafs',
    summaryRo:
      'Aasmaan aur pahadon ko dekh kar socho. Jo apne Rab ke saamne khade hone se dara aur nafs ko buri khwahishat se roka, uska thikana Jannat hai.',
  },
  '80:1': {
    summaryRo:
      'Allah ne sikhaya ke deen mein duniyaawi martaba nahi, dil ki talab mayne rakhti hai—ek mukhlis na-bina sahabi bade sardaron se zyada qeemti hai. Qiyamat ke din har koi apni fikr mein bhagega.',
  },
  '81:1': {
    summaryRo:
      '12 bade manazir ke baad har rooh jaan legi ke woh kya le kar aayi hai. Yeh Quran shaitan ka kalam nahi balki seedhe chalne chahne walon ke liye naseehat hai.',
  },
  '82:1': {
    summaryRo:
      'Jab aasmaan phat jayega aur qabrein ulat di jayengi, us din se pehle yeh dil ko hila dene wala sawaal hai: apne meharbaan Rab se itne be-parwah kyun ho gaye?',
  },
  '83:1': {
    summaryRo:
      'Apne liye poora lena aur doosron ko kam dena—yeh dohra miyaar tabahi hai. Gunah dilon par zang (Raan) laga dete hain, jabki nek log Allah ke qurb aur tasneem ke chashmon mein honge.',
  },
  '84:1': {
    summaryRo:
      'Chahe maano ya na maano, har insan har saans ke saath apne Rab se mulaqat ki taraf badh raha hai. Khush-kismat woh hai jise naama-e-amaal daayein haath mein mile.',
  },
  '85:1': {
    summaryRo:
      'Jin mominon ko sirf imaan ki wajah se aag ke gaddhon mein daala gaya, Allah ne unka haq zaya nahi kiya. Zaalimon ki pakad sakht hai aur Quran Lauh-e-Mahfooz mein mehfooz hai.',
  },
  '86:1': {
    summaryRo:
      'Chamakne wale taare ki qasam: har shakhs par ek nigehbaan muqarrar hai. Ek mamooli qatre se banne wala insan dobara zinda kyun nahi ho sakta?',
  },
  '87:1': {
    summaryRo:
      'Allah ne har cheez ko behtareen andaaze se banaya aur raasta dikhaya. Asal kamyab woh hai jisne khud ko paak kiya aur namaz qaim ki—kyunki aakhirat behtar aur baaqi rehne wali hai.',
  },
  '88:1': {
    summaryRo:
      'Oont ki banawat, aasmaan ki bulandi aur zamiin ke bichone ko dekho. Nabi ﷺ ka kaam sirf yaad dilana hai, zabardasti musallat hona nahi.',
  },
  '89:1': {
    summaryRo:
      'Aad, Thamud aur Firaun jaisi taaqatwar qaumein bhi zulm ki wajah se mit gaye. Insan izzat aur rizq ko miyaar samajhta hai, jabki asal miyaar yateem aur miskeen ki madad aur aakhirat ki tayyari hai.',
  },
  '90:1': {
    summaryRo:
      'Insaan ko mehnat aur aazmaish mein paida kiya gaya hai. Do aankhein aur zabaan de kar Allah ne do raaste dikhaye—mushkil magar nek raasta hai ghulam azaad karna, bhooke ko khilana aur sabr-o-rehmat ki wasiyat.',
  },
  '91:1': {
    summaryRo:
      'Suraj, chaand, din-raat aur nafs ki qasam: har dil mein bhalai aur burai ki samajh daal di gayi hai. Kamyabi sirf nafs ko saaf rakhne (Tazkiyah) mein hai.',
  },
  '92:1': {
    summaryRo:
      'Jo Allah ki raah mein kharch karta hai, taqwa rakhta hai aur sachai manta hai, Allah uske liye bhalai ka raasta aasaan kar deta hai.',
  },
  '93:1': {
    summaryRo:
      'Jab dil udaas ho aur lage ke raasta band hai, Ad-Duha yaad dilati hai ke Rab na naraaz hua hai na usne chhoda hai—tumhara har agla marhala pichle se behtar hoga. Yateem aur sawaal karne wale se narmi rakho.',
  },
  '94:1': {
    summaryRo:
      'Allah ne aap ﷺ ka seena khol diya aur bojh halka kiya. Ek mushkil ke saath do-do aasaaniyan hain—jab ek kaam se farigh ho to doosri ibadat mein lag jao.',
  },
  '95:1': {
    summaryRo:
      'Allah ne insan ko behtareen saanche mein banaya. Jo imaan aur nek amaal se gira woh neeche chala gaya, magar imaan walon ke liye be-hisab ajr hai.',
  },
  '96:1': {
    summaryRo:
      'Pehla hukm hi ilm aur padhne ka tha. Insaan jab khud ko be-niyaz samajhta hai to sarkash ho jata hai—lekin sajda karo aur Allah ke qareeb ho jao.',
  },
  '97:1': {
    summaryRo:
      'Is mubarak raat mein Quran naazil hua aur farishte har hukm le kar utarte hain. Fajr tak poori raat salaamti hi salaamti hoti hai.',
  },
  '98:1': {
    summaryRo:
      'Poore deen ka khulasa bilkul saaf hai: sirf Allah ke liye mukhlis hokar ibadat karna, namaz qaim karna aur zakat dena. Nek imaan wale log hi behtareen makhlooq (Khair-ul-Bariyyah) hain.',
  },
  '99:1': {
    summaryRo:
      'Jab zamiin apni saari baatein bayaan kar degi, us din koi bhi nek kaam ya chhoti si ghalti chhupi nahi rahegi—har zarra hisaab mein aayega.',
  },
  '100:1': {
    summaryRo:
      'Ghode apne malik ke liye jaan lada dete hain, magar insan maal ki mohabbat mein apne Rab ki ne’maton ka na-shukra ban jata hai—jabki dilon ke saare raaz khulne wale hain.',
  },
  '101:1': {
    summaryRo:
      'Jab pahad rooyi ki tarah udenge, tab sirf ek cheez kaam aayegi: jiske nek amaal ka palda bhari hoga woh raazi karne wali zindagi payega.',
  },
  '102:1': {
    summaryRo:
      'Ek doosre se aage badhne aur jama karne ki daud ne tumhe ghafil kar diya, yahan tak ke qabristan pahunch gaye. Har ne’mat ke baare mein zaroor poocha jayega.',
  },
  '103:1': {
    summaryRo:
      'Zamane ki qasam, har insan ghaate mein hai—siwaye unke jin mein yeh 4 cheezein hon: sachcha imaan, nek amaal, haq ki nasihat aur sabr ki talkeen.',
  },
  '104:1': {
    summaryRo:
      'Jo logon ki peeth peeche aib nikalta hai aur samajhta hai ke uski jama ki hui daulat use hamesha zinda rakhegi, uske liye Hutamah (dil tak pahunchne wali aag) ki sakht tanbeeh hai.',
  },
  '105:1': {
    summaryRo:
      'Abraha Kaaba girane aaya to Allah ne ababeel ke zariye bade se bade lashkar ko khaye hue bhoose jaisa bana diya.',
  },
  '106:1': {
    summaryRo:
      'Bhook mein khana aur khauf mein aman dene wale is Ghar (Kaaba) ke Rab ki ibadat aur shukr ada karo.',
  },
  '107:1': {
    summaryRo:
      'Deen ko jhutlane ki nishaani sirf aqeeda nahi, rawayya bhi hai—yateem ko dhakka dena, bhooke ki fikr na karna, namaz mein susti aur chhoti madad bhi rok lena.',
  },
  '108:1': {
    summaryRo:
      'Jab mukhalifeen ne Nabi ﷺ ko "be-naam-o-nishan" kaha to Allah ne Kawthar (be-intiha khair) ataa ki. Shukr ke taur par sirf Rab ke liye namaz aur qurbani karo.',
  },
  '109:1': {
    summaryRo:
      'Aqeede mein koi samjhauta nahi—saaf aur pur-sukoon elaan ke ham sirf Allah ki ibadat karte hain, shirk ka koi raasta nahi.',
  },
  '110:1': {
    summaryRo:
      'Jab Allah ki madad aur badi kamyabi aaye to itrao mat—balki Rab ki taarif karo aur maafi maango, woh taubah qubool karne wala hai.',
  },
  '111:1': {
    summaryRo:
      'Rishtedari aur daulat tab kisi kaam nahi aati jab insan khud haq ki mukhalifat par tul jaye.',
  },
  '112:1': {
    summaryRo:
      'Kaho Allah ek hai (Ahad), woh Be-niyaz hai (As-Samad—sab uske mohtaj, woh kisi ka nahi), na uski koi aulaad hai na woh kisi se paida hua, aur us jaisa koi nahi.',
  },
  '113:1': {
    summaryRo:
      'Har burai, raat ke andhere, phoonk maarne walon aur hasad karne wale ki nazar se bachne ke liye subah ke Maalik ki panah maangne ki rozana dua.',
  },
  '114:1': {
    summaryRo:
      'Insaanon ke Rab, Baadshah aur Ma’bood ki panah—taake jinon aur insaanon mein se chhup kar dil mein burai daalne wale waswason (Shaitan) se hifazat rahe.',
  },
};
