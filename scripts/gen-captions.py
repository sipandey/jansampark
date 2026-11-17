#!/usr/bin/env python3
"""Generates assets/templates/captions/*.json (reviewed template captions, docs/06). 👤 Wording needs human review.
Placeholders allowed: {name} {designation} {constituency} {occasion}. No emojis (solemn tones). No claims beyond
widely known facts, no politics, no community-specific religious phrasing."""
import json, os

S = "\n\n— {name}"
OUT = os.path.join("assets", "templates", "captions")
os.makedirs(OUT, exist_ok=True)

# slug -> { "hi": [(headline, caption)...], "en": [...] }
OCC = {
"national-youth-day": {
 "hi": [("राष्ट्रीय युवा दिवस की शुभकामनाएं","स्वामी विवेकानंद की जयंती पर राष्ट्रीय युवा दिवस की हार्दिक शुभकामनाएं। देश के युवाओं की ऊर्जा और संकल्प से ही हमारा भविष्य उज्ज्वल है।"),
        ("युवा शक्ति को नमन","राष्ट्रीय युवा दिवस पर सभी युवा साथियों को बधाई। आप अपने सपनों को मेहनत और लगन से साकार करें, यही कामना है।"),
        ("युवाओं को हार्दिक शुभकामनाएं","स्वामी विवेकानंद जी की जयंती पर उन्हें नमन। राष्ट्रीय युवा दिवस पर सभी को शुभकामनाएं।")],
 "en": [("Happy National Youth Day","Warm wishes on National Youth Day, the birth anniversary of Swami Vivekananda. The energy and resolve of our youth light up the nation's future."),
        ("Salute to Youth Power","Greetings to all young friends on National Youth Day. May you turn your dreams into reality with hard work and dedication."),
        ("Wishes to Our Youth","Remembering Swami Vivekananda on his birth anniversary. Best wishes to everyone on National Youth Day.")]},
"parakram-diwas": {
 "hi": [("पराक्रम दिवस पर सादर नमन","नेताजी सुभाष चंद्र बोस की जयंती पर पराक्रम दिवस के अवसर पर उन्हें शत-शत नमन। उनका साहस और देशभक्ति हमें सदैव प्रेरित करती रहेगी।"),
        ("नेताजी को शत-शत नमन","पराक्रम दिवस पर नेताजी सुभाष चंद्र बोस को श्रद्धापूर्वक नमन। उनके आदर्श हमारे लिए प्रेरणा हैं।"),
        ("साहस को सादर नमन","पराक्रम दिवस पर नेताजी की जयंती पर देशभक्ति और निडरता के उनके संदेश को याद करते हुए सादर नमन।")],
 "en": [("Humble Tributes on Parakram Diwas","Paying respects to Netaji Subhas Chandra Bose on his birth anniversary. His courage and patriotism will always inspire us."),
        ("Salutations to Netaji","On Parakram Diwas, we remember Netaji Subhas Chandra Bose with deep respect. His ideals remain a source of inspiration."),
        ("Honouring Courage","Remembering Netaji's fearless spirit and love for the nation on Parakram Diwas. Respectful tributes.")]},
"republic-day": {
 "hi": [("गणतंत्र दिवस की हार्दिक शुभकामनाएं","गणतंत्र दिवस की हार्दिक शुभकामनाएं। आज का दिन हमें अपने संविधान के मूल्यों और कर्तव्यों की याद दिलाता है।"),
        ("गणतंत्र दिवस मुबारक","आप सभी को गणतंत्र दिवस की बहुत-बहुत बधाई। आइए, संविधान में निहित समानता और न्याय के आदर्शों को अपनाने का संकल्प लें।"),
        ("जय हिंद, जय भारत","गणतंत्र दिवस के पावन अवसर पर सभी देशवासियों को शुभकामनाएं। देश की एकता और अखंडता बनी रहे।")],
 "en": [("Happy Republic Day","Warm wishes on Republic Day. Today reminds us of the values and duties enshrined in our Constitution."),
        ("Republic Day Greetings","Heartfelt greetings to everyone on Republic Day. Let us resolve to uphold the ideals of equality and justice in our Constitution."),
        ("Jai Hind","Best wishes to all fellow citizens on Republic Day. May our nation's unity and integrity always remain strong.")]},
"martyrs-day": {
 "hi": [("शहीदों को विनम्र श्रद्धांजलि","शहीद दिवस पर देश के लिए बलिदान देने वाले सभी वीरों को विनम्र श्रद्धांजलि। उनका त्याग हमें सदैव प्रेरित करेगा।"),
        ("शत-शत नमन","शहीद दिवस पर उन सभी को सादर नमन जिन्होंने देश के लिए अपना जीवन समर्पित किया।"),
        ("बलिदान को सादर नमन","शहीद दिवस पर हम उनके त्याग को याद करते हैं और उन्हें श्रद्धांजलि अर्पित करते हैं।")],
 "en": [("Humble Tributes to Martyrs","On Martyrs' Day, humble tributes to all the brave who sacrificed their lives for the nation. Their sacrifice will always inspire us."),
        ("Salutations","On Martyrs' Day, we bow in respect to everyone who dedicated their life to the country."),
        ("Remembering Their Sacrifice","We remember their sacrifice and pay our respects on Martyrs' Day.")]},
"womens-day": {
 "hi": [("महिला दिवस की शुभकामनाएं","अंतरराष्ट्रीय महिला दिवस पर सभी महिलाओं को हार्दिक शुभकामनाएं। आपका साहस और योगदान समाज की प्रगति की नींव है।"),
        ("नारी शक्ति को सलाम","महिला दिवस पर हर उस महिला को सम्मान जो अपने परिवार और समाज को आगे बढ़ाने में जुटी है।"),
        ("सम्मान और समानता","अंतरराष्ट्रीय महिला दिवस की बधाई। आइए, हर क्षेत्र में महिलाओं के लिए बराबर अवसर और सम्मान का संकल्प लें।")],
 "en": [("Happy Women's Day","Warm wishes to all women on International Women's Day. Your courage and contribution are the foundation of society's progress."),
        ("Saluting Women","On Women's Day, respect to every woman who works to move her family and community forward."),
        ("Respect and Equality","Greetings on International Women's Day. Let us commit to equal opportunity and respect for women in every field.")]},
"ambedkar-jayanti": {
 "hi": [("आंबेडकर जयंती पर सादर नमन","डॉ. भीमराव आंबेडकर की जयंती पर उन्हें सादर नमन। संविधान निर्माण में उनका योगदान सदैव याद किया जाएगा।"),
        ("बाबासाहेब को नमन","आंबेडकर जयंती पर समानता और न्याय के उनके विचारों को याद करते हुए श्रद्धापूर्वक नमन।"),
        ("समानता और न्याय के आदर्श","आंबेडकर जयंती की शुभकामनाएं। आइए, उनके दिखाए रास्ते पर चलकर एक न्यायपूर्ण समाज बनाने का संकल्प लें।")],
 "en": [("Tributes on Ambedkar Jayanti","Paying respects to Dr. B. R. Ambedkar on his birth anniversary. His contribution to the making of the Constitution will always be remembered."),
        ("Salutations to Babasaheb","On Ambedkar Jayanti, we remember his ideas of equality and justice with deep respect."),
        ("Ideals of Equality and Justice","Greetings on Ambedkar Jayanti. Let us resolve to build a just society by following the path he showed.")]},
"labour-day": {
 "hi": [("मज़दूर दिवस की शुभकामनाएं","मज़दूर दिवस पर सभी श्रमिक साथियों को सम्मान और शुभकामनाएं। आपकी मेहनत से ही देश आगे बढ़ता है।"),
        ("श्रम को सलाम","मज़दूर दिवस पर हर मेहनतकश को नमन। आपके पसीने से हमारे शहर और गांव बनते हैं।"),
        ("मेहनतकश साथियों को नमन","मज़दूर दिवस पर श्रमिकों के सम्मान, सुरक्षा और बेहतर जीवन की कामना के साथ हार्दिक शुभकामनाएं।")],
 "en": [("Happy Labour Day","On Labour Day, respect and best wishes to all workers. The nation moves forward because of your hard work."),
        ("Salute to Hard Work","Honouring every working person on Labour Day. Our towns and villages are built by your effort."),
        ("Respect for Workers","Greetings on Labour Day, with wishes for dignity, safety and a better life for all workers.")]},
"yoga-day": {
 "hi": [("योग दिवस की शुभकामनाएं","अंतरराष्ट्रीय योग दिवस की हार्दिक शुभकामनाएं। योग को अपनाएं, स्वस्थ और ऊर्जावान रहें।"),
        ("स्वस्थ तन, स्वस्थ मन","योग दिवस पर सभी से अपील है कि रोज़ कुछ समय योग के लिए निकालें। स्वस्थ रहें, खुश रहें।"),
        ("योग से निरोग","अंतरराष्ट्रीय योग दिवस पर सभी को बधाई। आइए, योग को अपनी दिनचर्या का हिस्सा बनाएं।")],
 "en": [("Happy Yoga Day","Warm wishes on International Yoga Day. Embrace yoga, stay healthy and energetic."),
        ("Healthy Body, Healthy Mind","On Yoga Day, an appeal to everyone to set aside a little time for yoga each day. Stay well, stay happy."),
        ("Yoga for Wellness","Greetings on International Yoga Day. Let us make yoga part of our daily routine.")]},
"independence-day": {
 "hi": [("स्वतंत्रता दिवस की शुभकामनाएं","स्वतंत्रता दिवस की हार्दिक शुभकामनाएं। आज़ादी के लिए संघर्ष करने वाले सभी वीरों को शत-शत नमन।"),
        ("आज़ादी का पर्व मुबारक","आप सभी को स्वतंत्रता दिवस की बहुत-बहुत बधाई। आइए, देश की एकता और प्रगति के लिए मिलकर काम करने का संकल्प लें।"),
        ("जय हिंद","स्वतंत्रता दिवस के अवसर पर सभी देशवासियों को शुभकामनाएं। हमारा तिरंगा सदा ऊंचा रहे।")],
 "en": [("Happy Independence Day","Warm wishes on Independence Day. Respectful salutations to all who struggled for our freedom."),
        ("Celebrating Freedom","Heartfelt greetings on Independence Day. Let us resolve to work together for the unity and progress of our nation."),
        ("Jai Hind","Best wishes to all fellow citizens on Independence Day. May our tricolour always fly high.")]},
"teachers-day": {
 "hi": [("शिक्षक दिवस की शुभकामनाएं","शिक्षक दिवस पर सभी गुरुजनों को सादर नमन। आपका मार्गदर्शन हमारे जीवन की सबसे बड़ी पूंजी है।"),
        ("गुरुजनों को नमन","डॉ. सर्वपल्ली राधाकृष्णन की जयंती पर शिक्षक दिवस की हार्दिक शुभकामनाएं। सभी शिक्षकों का आभार।"),
        ("शिक्षकों का सम्मान","शिक्षक दिवस पर उन सभी का आभार जो ज्ञान का दीप जलाकर समाज को रोशन करते हैं।")],
 "en": [("Happy Teachers' Day","On Teachers' Day, respectful greetings to all teachers. Your guidance is the greatest treasure in our lives."),
        ("Respect to Our Teachers","Best wishes on Teachers' Day, the birth anniversary of Dr. Sarvepalli Radhakrishnan. Gratitude to all teachers."),
        ("Honouring Teachers","On Teachers' Day, thanks to everyone who lights the lamp of knowledge and brightens our society.")]},
"hindi-diwas": {
 "hi": [("हिंदी दिवस की शुभकामनाएं","हिंदी दिवस की हार्दिक शुभकामनाएं। आइए, अपनी भाषा पर गर्व करें और उसे रोज़मर्रा के कामकाज में अपनाएं।"),
        ("हिंदी पर गर्व","हिंदी दिवस पर सभी भाषा प्रेमियों को बधाई। हमारी भाषा हमारी पहचान और हमारे संवाद की शक्ति है।"),
        ("अपनी भाषा, अपनी पहचान","हिंदी दिवस पर सभी को शुभकामनाएं। हिंदी के प्रचार-प्रसार में सबका योगदान सराहनीय है।")],
 "en": [("Happy Hindi Diwas","Warm wishes on Hindi Diwas. Let us take pride in our language and use it in our everyday work."),
        ("Proud of Hindi","Greetings to all language lovers on Hindi Diwas. Our language is our identity and the strength of our communication."),
        ("Our Language, Our Identity","Best wishes on Hindi Diwas. Everyone's contribution to spreading Hindi is appreciated.")]},
"gandhi-jayanti": {
 "hi": [("गांधी जयंती पर सादर नमन","महात्मा गांधी की जयंती पर उन्हें सादर नमन। सत्य और अहिंसा का उनका संदेश आज भी प्रासंगिक है।"),
        ("बापू को नमन","गांधी जयंती पर बापू को श्रद्धापूर्वक नमन। आइए, उनके आदर्शों से प्रेरणा लें।"),
        ("सत्य और अहिंसा","गांधी जयंती की शुभकामनाएं। सादगी, सत्य और सद्भाव के संदेश को अपने जीवन में अपनाएं।")],
 "en": [("Tributes on Gandhi Jayanti","Paying respects to Mahatma Gandhi on his birth anniversary. His message of truth and non-violence remains relevant today."),
        ("Salutations to Bapu","On Gandhi Jayanti, we bow to Bapu with respect. Let us draw inspiration from his ideals."),
        ("Truth and Non-violence","Greetings on Gandhi Jayanti. Let us adopt the message of simplicity, truth and harmony in our lives.")]},
"rashtriya-ekta-diwas": {
 "hi": [("राष्ट्रीय एकता दिवस","सरदार वल्लभभाई पटेल की जयंती पर राष्ट्रीय एकता दिवस के अवसर पर उन्हें सादर नमन। देश की एकता बनाए रखने का संकल्प लें।"),
        ("सरदार पटेल को नमन","राष्ट्रीय एकता दिवस पर सरदार पटेल को श्रद्धांजलि। उनका योगदान देश को एकजुट रखने की प्रेरणा देता है।"),
        ("एकता का संकल्प","राष्ट्रीय एकता दिवस की शुभकामनाएं। आइए, भाईचारे और एकता के साथ देश को आगे बढ़ाएं।")],
 "en": [("Rashtriya Ekta Diwas","Paying respects to Sardar Vallabhbhai Patel on his birth anniversary, Rashtriya Ekta Diwas. Let us resolve to keep our nation united."),
        ("Tributes to Sardar Patel","On Rashtriya Ekta Diwas, humble tributes to Sardar Patel. His contribution inspires us to keep the country together."),
        ("Resolve for Unity","Greetings on Rashtriya Ekta Diwas. Let us move the country forward in brotherhood and unity.")]},
"childrens-day": {
 "hi": [("बाल दिवस की शुभकामनाएं","बाल दिवस पर सभी बच्चों को ढेर सारा प्यार और शुभकामनाएं। आप देश का भविष्य हैं।"),
        ("बच्चे हमारा भविष्य","बाल दिवस की बधाई। आइए, हर बच्चे को शिक्षा, सुरक्षा और खुशहाल बचपन देने का संकल्प लें।"),
        ("मुस्कुराता बचपन","बाल दिवस पर सभी बच्चों को शुभकामनाएं। खूब पढ़ें, खेलें और आगे बढ़ें।")],
 "en": [("Happy Children's Day","Lots of love and best wishes to all children on Children's Day. You are the future of the country."),
        ("Children Are Our Future","Greetings on Children's Day. Let us resolve to give every child education, safety and a happy childhood."),
        ("A Smiling Childhood","Best wishes to all children on Children's Day. Study well, play, and keep moving forward.")]},
"constitution-day": {
 "hi": [("संविधान दिवस की शुभकामनाएं","संविधान दिवस पर सभी देशवासियों को शुभकामनाएं। आइए, संविधान के मूल्यों का पालन करने का संकल्प लें।"),
        ("संविधान के प्रति सम्मान","संविधान दिवस पर हम अपने संविधान और उसके निर्माताओं के प्रति आभार व्यक्त करते हैं।"),
        ("अधिकार और कर्तव्य","संविधान दिवस की बधाई। अपने अधिकारों के साथ अपने कर्तव्यों को भी निभाएं।")],
 "en": [("Happy Constitution Day","Greetings to all citizens on Constitution Day. Let us resolve to follow the values of our Constitution."),
        ("Respect for the Constitution","On Constitution Day, we express gratitude to our Constitution and those who framed it."),
        ("Rights and Duties","Best wishes on Constitution Day. Along with our rights, let us also fulfil our duties.")]},
"christmas": {
 "hi": [("क्रिसमस की शुभकामनाएं","क्रिसमस की हार्दिक शुभकामनाएं। प्रेम, शांति और सद्भाव का यह पर्व सभी के जीवन में खुशियां लाए।"),
        ("क्रिसमस मुबारक","आप सभी को क्रिसमस की बहुत-बहुत बधाई। यह पर्व आपके परिवार में सुख और शांति लाए।"),
        ("प्रेम और शांति का पर्व","क्रिसमस के अवसर पर सभी को शुभकामनाएं। आइए, आपसी प्रेम और भाईचारे को मजबूत करें।")],
 "en": [("Merry Christmas","Warm wishes this Christmas. May this festival of love, peace and harmony bring happiness into everyone's life."),
        ("Christmas Greetings","Heartfelt greetings to all on Christmas. May it bring joy and peace to your family."),
        ("A Festival of Love and Peace","Best wishes on Christmas. Let us strengthen mutual love and brotherhood.")]},
}

# category fallbacks use {occasion}
CAT = {
"festival": {
 "hi": [("हार्दिक शुभकामनाएं","{occasion} के पावन अवसर पर आप सभी को हार्दिक शुभकामनाएं। यह पर्व आपके जीवन में सुख, शांति और समृद्धि लाए।"),
        ("आपको एवं परिवार को बधाई","{occasion} की आप सभी को बहुत-बहुत बधाई। आपके घर में खुशियां बनी रहें।"),
        ("खुशियां और सद्भाव","{occasion} पर सभी को शुभकामनाएं। आपसी प्रेम और भाईचारे के साथ यह पर्व मनाएं।")],
 "en": [("Warm Wishes","On the auspicious occasion of {occasion}, warm wishes to all of you. May this festival bring happiness, peace and prosperity to your life."),
        ("Greetings to You and Your Family","Heartfelt greetings on {occasion}. May joy always stay in your home."),
        ("Joy and Harmony","Best wishes on {occasion}. Celebrate with love and brotherhood.")]},
"national": {
 "hi": [("हार्दिक शुभकामनाएं","{occasion} पर सभी देशवासियों को हार्दिक शुभकामनाएं। आइए, देश की प्रगति और एकता के लिए मिलकर काम करें।"),
        ("बधाई एवं शुभकामनाएं","{occasion} की आप सभी को बधाई। हम सब मिलकर अपने समाज को और मजबूत बनाएं।"),
        ("देश के नाम","{occasion} के अवसर पर सभी को शुभकामनाएं। जय हिंद।")],
 "en": [("Warm Wishes","Warm wishes to all citizens on {occasion}. Let us work together for the progress and unity of the country."),
        ("Greetings and Best Wishes","Greetings on {occasion}. Together, let us make our society stronger."),
        ("For the Nation","Best wishes to everyone on {occasion}. Jai Hind.")]},
"commemoration": {
 "hi": [("विनम्र श्रद्धांजलि","{occasion} पर हम उन्हें सादर नमन करते हैं। उनके विचार और आदर्श हमें सदैव प्रेरणा देते रहेंगे।"),
        ("शत-शत नमन","{occasion} के अवसर पर उन्हें श्रद्धापूर्वक नमन। उनका योगदान सदैव याद रखा जाएगा।"),
        ("सादर नमन","{occasion} पर उनके आदर्शों को याद करते हुए हम उन्हें श्रद्धांजलि अर्पित करते हैं।")],
 "en": [("Humble Tributes","On {occasion}, we pay our respects to them. Their thoughts and ideals will always inspire us."),
        ("Salutations","On {occasion}, we bow to them with respect. Their contribution will always be remembered."),
        ("Respectful Remembrance","Remembering their ideals on {occasion}, we offer our tributes.")]},
"local": {
 "hi": [("हार्दिक शुभकामनाएं","{occasion} के अवसर पर सभी क्षेत्रवासियों को हार्दिक शुभकामनाएं। आप सभी की सहभागिता से यह आयोजन सफल हो।"),
        ("आप सभी को बधाई","{occasion} की आप सभी को बधाई। हमारे क्षेत्र की पहचान और परंपरा बनी रहे।"),
        ("मिलकर मनाएं","{occasion} पर सभी को शुभकामनाएं। आइए, उत्साह और भाईचारे के साथ इसमें शामिल हों।")],
 "en": [("Warm Wishes","On the occasion of {occasion}, warm wishes to everyone in our area. May this event succeed with everyone's participation."),
        ("Congratulations to All","Greetings on {occasion}. May the identity and traditions of our area live on."),
        ("Celebrate Together","Best wishes on {occasion}. Let us join in with enthusiasm and brotherhood.")]},
"condolence": {
 "hi": [("विनम्र श्रद्धांजलि","{occasion}। ईश्वर दिवंगत आत्मा को शांति दे और शोक संतप्त परिवार को यह दुख सहने की शक्ति प्रदान करे।"),
        ("भावभीनी श्रद्धांजलि","{occasion}। इस दुख की घड़ी में हम शोक संतप्त परिवार के साथ हैं।"),
        ("गहरी संवेदना","{occasion}। परिवार के प्रति हमारी गहरी संवेदनाएं। दिवंगत आत्मा को शांति मिले।")],
 "en": [("Humble Tributes","{occasion}. May the departed soul find peace, and may the bereaved family be given the strength to bear this loss."),
        ("Heartfelt Condolences","{occasion}. In this hour of grief, we stand with the bereaved family."),
        ("Deepest Sympathy","{occasion}. Our deepest condolences to the family. May the departed soul rest in peace.")]},
"congratulation": {
 "hi": [("हार्दिक बधाई","{occasion}। आपको हार्दिक बधाई और भविष्य के लिए अनेक शुभकामनाएं।"),
        ("बहुत-बहुत बधाई","{occasion}। यह सफलता आपकी मेहनत का फल है। आगे भी ऐसे ही बढ़ते रहें।"),
        ("गर्व का क्षण","{occasion}। इस उपलब्धि पर पूरे क्षेत्र को गर्व है। हार्दिक बधाई।")],
 "en": [("Heartfelt Congratulations","{occasion}. Warm congratulations and many good wishes for the future."),
        ("Many Congratulations","{occasion}. This success is the fruit of your hard work. Keep moving ahead."),
        ("A Proud Moment","{occasion}. The whole area is proud of this achievement. Congratulations.")]},
}

def write(key, lang, pairs):
    variants = []
    for i, (h, c) in enumerate(pairs, 1):
        assert len(h) <= 40, (key, lang, h, len(h))
        assert len(c) + len(S) <= 600, (key, lang, i)
        variants.append({"id": f"{key}-{lang}-{i}", "headline": h, "caption": c + S})
    with open(os.path.join(OUT, f"{key}.{lang}.json"), "w", encoding="utf8") as f:
        json.dump({"variants": variants}, f, ensure_ascii=False, indent=2); f.write("\n")

for table in (OCC, CAT):
    for key, langs in table.items():
        for lang, pairs in langs.items():
            write(key, lang, pairs)
print("wrote", len(os.listdir(OUT)), "files")
