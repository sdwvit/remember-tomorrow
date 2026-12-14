// Texts of the AI script (public/script/rtq.rtq) that it says in conversations: SAY pieces, SAYTO option labels, race names and race descriptions.
// The script holds only the short keys; tr() (i18n.ts) turns a key into the language of the game and puts the original leading/trailing whitespace back,
// because the script glues pieces together (race titles are variables between them). A key not listed shows as written.
// A key ending in gen / ins / acc / sg / formal is a form of the same English text that other languages inflect (Ukrainian case, register).
export const DIALOG_TEXT: Record<string, { en: string; uk: string }> = {
  we_are_envoys: { en: "We are envoys of", uk: "Ми - посланці" },
  come_to_you: {
    en: ", come to you with the lowest bow. We beg you to honor us with a meeting with your government to present modest gifts from our home planet.",
    uk: ", прийшли до Вас із найнижчим уклоном. Просимо удостоїти нас честі зустрічі з Вашим урядом для піднесення скромних дарів від нашої рідної планети.",
  },
  we_greet_you: {
    en: "We greet you, star brothers! We are representatives of",
    uk: "Вітаємо вас, зоряні брати! Ми - представники",
  },
  come_to_you_in: {
    en: ", come to you in peace. Please receive our embassy aboard.",
    uk: ", прибули до вас із миром. Просимо прийняти на борт наше посольство.",
  },
  attention_you_are: {
    en: "Attention! You are approaching a solar system controlled by the government of",
    uk: "Увага! Ви наближаєтеся до сонячної системи, що перебуває під контролем уряду",
  },
  we_are_representatives: {
    en: "We are representatives of",
    uk: "Ми - представники",
  },
  we_greet_the: { en: ", we greet the envoys of", uk: ", вітаємо посланців" },
  please_accept_modest: {
    en: ". Please accept modest gifts from our government; we hope for an early meeting to receive its blessed patronage.",
    uk: ". Просимо прийняти скромні дари від нашого уряду й сподіваємося на скору зустріч для отримання його благословенного покровительства.",
  },
  the_government_and: {
    en: "The government and the entire population of",
    uk: "Уряд і все населення",
  },
  greet_the_fleet: { en: "greet the fleet of", uk: "вітають флот" },
  we_are_glad: {
    en: ". We are glad to assure you of our most sincere feelings of friendship and trust between our peoples.",
    uk: ". Ми раді запевнити вас у наших найщиріших почуттях дружби й довіри між нашими народами.",
  },
  decline_the_duel: {
    en: "Decline the duel.",
    uk: "Відмовитися від поєдинку.",
  },
  accept_the_challenge: { en: "Accept the challenge.", uk: "Прийняти виклик." },
  class: { en: "Class:", uk: "Клас:" },
  model: { en: "Model:", uk: "Модель:" },
  under_the_circumstances: {
    en: "Under the circumstances, we are forced to declare war on you!",
    uk: "За цих обставин ми змушені оголосити вам війну!",
  },
  under_the_circumstances_we: {
    en: "Under the circumstances, we were forced to decide to end our alliance. We hope that our peoples will nevertheless keep a respectful and trusting attitude toward each other.",
    uk: "За цих обставин ми були змушені ухвалити рішення про припинення нашого союзу. Сподіваємося, що наші народи все ж збережуть повагу й довіру одне до одного.",
  },
  end_conversation: { en: "[End conversation]", uk: "[Закінчити розмову]" },
  we_have_nothing: {
    en: "We have nothing to talk about with you,",
    uk: "Нам нема про що говорити з тобою,",
  },
  we_will_hear: { en: "We will hear you out,", uk: "Ми тебе вислухаємо," },
  but_be_brief: { en: ", but be brief!", uk: ", але будь стислим!" },
  we_greet_you_2: { en: "We greet you,", uk: "Вітаємо тебе," },
  we_are_glad_to: {
    en: "We are glad to greet our good neighbor.",
    uk: "Ми раді вітати нашого доброго сусіда.",
  },
  we_are_glad_to_greet: {
    en: "We are glad to greet our good neighbor and ally!",
    uk: "Ми раді вітати нашого доброго сусіда й союзника!",
  },
  we_admit_defeat: {
    en: "We admit defeat! We humbly ask",
    uk: "Ми визнаємо свою поразку! Покірно просимо",
  },
  to_withdraw_its: {
    en: "to withdraw its mighty fleet from our borders!",
    uk: "відвести свій могутній флот від наших кордонів!",
  },
  our_military_alliance: {
    en: "Our military alliance now also includes",
    uk: "До нашого військового альянсу тепер входить ще й",
  },
  the_military_advantage: {
    en: "! The military advantage is wholly on our side. We propose that you cease hostilities at once!",
    uk: "! Військова перевага повністю на нашому боці. Пропонуємо вам негайно припинити бойові дії!",
  },
  you_have_violated: {
    en: "! You have violated our ban on building ships larger than a corvette! You will be punished for it!",
    uk: "! Ти порушив нашу заборону на будівництво кораблів більших за корвет! Ти будеш за це покараний!",
  },
  we_accept_your: {
    en: "We accept your plea,",
    uk: "Ми приймаємо твоє прохання,",
  },
  our_mighty_fleet: {
    en: ". Our mighty fleet will lift the blockade of your colonies. May your descendants' descendants,",
    uk: ". Наш могутній флот зніме блокаду твоїх колоній. Нехай нащадки твоїх нащадків,",
  },
  remember_this_lesson: {
    en: ", remember this lesson!",
    uk: ", пам'ятають цей урок!",
  },
  but_as_a: {
    en: ". But as a token of reconciliation we want all the colonies blockaded by our fleet, as compensation for the losses we suffered during the war.",
    uk: ". Але на знак примирення ми хочемо отримати всі колонії, блоковані нашим флотом, як компенсацію за втрати, яких ми зазнали під час війни.",
  },
  but_for_the: {
    en: ". But for the sake of the security of",
    uk: ". Але задля безпеки",
  },
  we_impose_a: {
    en: "we impose a strict ban on building ships of a class above corvette, and all existing ones must be destroyed.",
    uk: "ми накладаємо найсуворішу заборону на будівництво кораблів класом вище за корвет, а всі наявні мають бути знищені.",
  },
  so_be_it: {
    en: "So be it! Reason has not left you,",
    uk: "Нехай буде так! Розум тебе не покинув,",
  },
  you_are_stupid: {
    en: ", you are stupid and aggressive by nature! Creatures like you have no place in free space! Our fleet will immediately begin bombarding your colonies to wipe out your wild kind forever!",
    uk: ", ти дурний і агресивний від природи! Таким створінням, як ти, немає місця у вільному космосі! Наш флот негайно почне бомбардування твоїх колоній, щоб назавжди знищити твій дикий рід!",
  },
  in_humility_we: {
    en: "In humility we accept your will. Let there be peace between our peoples!",
    uk: "Зі смиренням ми приймаємо вашу волю. Нехай буде мир між нашими народами!",
  },
  by_agreeing_to: {
    en: "By agreeing to your terms we sign our own death sentence. Your greed knows no bounds! We will die fighting!",
    uk: "Погодившись на ваші умови, ми самі підписуємо собі смертний вирок. Ваша жадібність не знає меж! Ми помремо в бою!",
  },
  that_will_not: {
    en: "That will not save you from total defeat! Our fleet is ready to destroy all the wretched rabble you have gathered under your command!",
    uk: "Це не врятує вас від повного розгрому! Наш флот готовий знищити весь той жалюгідний набрід, який ви зібрали під своїм командуванням!",
  },
  we_agree_to: {
    en: "We agree to cease hostilities, but only if your new alliance is dissolved!",
    uk: "Ми згодні припинити бойові дії, але лише за умови розпуску вашого нового союзу!",
  },
  end_the_war: {
    en: "[End the war, break the alliance]",
    uk: "[Припинити війну, розірвати союз]",
  },
  continue_the_war: { en: "[Continue the war]", uk: "[Продовжити війну]" },
  ceases_hostilities_may: {
    en: "ceases hostilities! May blessed times of peace and concord come.",
    uk: "припиняє бойові дії! Нехай настануть благословенні часи миру й злагоди.",
  },
  we_are_at: { en: "We are at war with", uk: "Ми перебуваємо у стані війни з" },
  we_ask_for: {
    en: ", we ask for your military support.",
    uk: ", просимо вашої військової підтримки.",
  },
  pose_a_serious: {
    en: "pose a serious threat to peace in the Galaxy.",
    uk: "становлять серйозну загрозу миру в Галактиці.",
  },
  we_have_never: {
    en: "We have never met representatives of this race.",
    uk: "Ми ніколи не зустрічали представників цієї раси.",
  },
  at_the_moment: { en: "At the moment", uk: "Наразі" },
  is_unable_to: {
    en: "is unable to send its battle fleet to support your state.",
    uk: "не може надіслати свій бойовий флот на підтримку вашої держави.",
  },
  very_well_we: {
    en: "Very well, we will send a limited contingent of troops to the sector of the Galaxy you are interested in, but we would like to receive as payment",
    uk: "Добре, ми направимо обмежений контингент військ у цікавий вам сектор Галактики, але хотіли б отримати як плату",
  },
  tons_of_burmiton: { en: "tons of burmiton.", uk: "тонн бурмітону." },
  agree: { en: "Agree", uk: "Згода" },
  refuse: { en: "Refuse", uk: "Відмова" },
  we_agree_with: {
    en: "We agree with your opinion of this race. Our space fleet will be sent to their colonies at once.",
    uk: "Ми згодні з вашою думкою про цю расу. Наш космічний флот буде негайно направлений до їхніх колоній.",
  },
  true_to_our: {
    en: "True to our allied duty, we are immediately sending our military formations to the area of operations. It only remains to decide under whose command our squadrons will serve.",
    uk: "Вірні нашому союзницькому обов'язку, ми негайно висилаємо свої військові з'єднання в район бойових дій. Лишилося вирішити, під чиїм командуванням будуть наші ескадри.",
  },
  and_are_suffering: {
    en: "and are suffering heavy losses; we ask you to act as mediator in peace talks.",
    uk: "і зазнаємо великих втрат, просимо вас виступити посередником у мирних переговорах.",
  },
  in_the_current: {
    en: "In the current situation,",
    uk: "У нинішній ситуації",
  },
  is_not_in: {
    en: "is not in a position to negotiate with the race you are interested in.",
    uk: "не в змозі вести переговори з расою, яка вас цікавить.",
  },
  we_will_certainly: {
    en: "We will certainly act as mediators in the peace talks and will do all we can to settle your conflict, but we would like to receive as payment for our services",
    uk: "Ми неодмінно виступимо посередниками в мирних переговорах і докладемо всіх зусиль до врегулювання вашого конфлікту, але хотіли б отримати як плату за послуги",
  },
  we_are_deeply: {
    en: "We are deeply saddened by the grievous situation at the front. Our fleet is moving out to the area of operations at once; perhaps the sight of our mighty fleet will calm your enemies.",
    uk: "Ми дуже засмучені таким сумним станом справ на фронті. Наш флот негайно вирушає в район бойових дій, можливо, вигляд нашого могутнього флоту вгамує ваших ворогів.",
  },
  you_are_waging: {
    en: "You are waging war against",
    uk: "Ви ведете бойові дії проти",
  },
  who_are_our: {
    en: ", who are our good neighbors. We ask you to stop the intervention at once, or you will be responsible for a new galactic war.",
    uk: ", які є нашими добрими сусідами. Просимо негайно припинити інтервенцію, інакше ви відповідатимете за нову галактичну війну.",
  },
  who_are_about: {
    en: ", who are about to join our common alliance. Our state acts as a mediator in negotiations and asks you to stop the intervention.",
    uk: ", які збираються вступити до нашого спільного альянсу. Наша держава виступає посередником у переговорах і просить припинити інтервенцію.",
  },
  endangering_the_existence: {
    en: ", endangering the existence of this race! We act as mediator in the peace talks.",
    uk: ", наражаючи на небезпеку існування цієї раси! Ми виступаємо посередником у мирних переговорах.",
  },
  is_not_interested: {
    en: "is not interested in your problems! Moreover, we are seriously concerned by the growing influence of your state in this sector of the galaxy. Our fleet is ready to fight on two fronts!",
    uk: "не цікавлять ваші проблеми! Більше того, ми сильно занепокоєні зростаючим впливом вашої держави в цьому секторі галактики. Наш флот готовий вести бойові дії на два фронти!",
  },
  will_cease_hostilities: {
    en: "will cease hostilities only after payment of reparations for",
    uk: "припинить бойові дії лише після виплати контрибуції за",
  },
  in_the_amount: { en: "in the amount of", uk: "у розмірі" },
  we_in_no: {
    en: "We in no way want to be the cause of a new Galactic war! We will pull our fleet back beyond the borders of this sector.",
    uk: "Ми в жодному разі не хочемо бути причиною розпалювання нової Галактичної війни! Ми відведемо свій флот за межі цього сектора.",
  },
  we_did_not: {
    en: "We did not know about the entry of",
    uk: "Ми не знали про вступ",
  },
  into_the_alliance: {
    en: "into the alliance. We will immediately withdraw our starships from their colonies.",
    uk: "до союзу. Ми негайно відведемо зорельоти від їхніх колоній.",
  },
  we_agree_to_accept: {
    en: "We agree to accept your proposal. Let there be negotiations.",
    uk: "Ми згодні прийняти вашу пропозицію. Нехай будуть переговори.",
  },
  sees_no_point: {
    en: "sees no point in your taking part in negotiations with this race!",
    uk: "не бачить сенсу у вашій участі в переговорах з цією расою!",
  },
  we_fully_agree: {
    en: "We fully agree with the opinion of our good neighbor. Hostilities will cease at once.",
    uk: "Ми повністю згодні з думкою нашого доброго сусіда. Бойові дії буде негайно припинено.",
  },
  we_consider_your: {
    en: "We consider your participation in the negotiations entirely superfluous.",
    uk: "Ми вважаємо вашу участь у переговорах цілком зайвою.",
  },
  prefers_to_deal: {
    en: "prefers to deal with its own internal affairs on its own!",
    uk: "воліє самостійно розбиратися у своїх внутрішніх справах!",
  },
  mourns_your_decision: {
    en: "mourns your decision: kindling the all-consuming flame of galactic war is easy, but only the gods can put it out. But you leave us no choice.",
    uk: "сумує через ваше рішення: розпалити всепожираюче полум'я галактичної війни легко, але загасити його під силу лише богам. Та ви не залишаєте нам вибору.",
  },
  accepts_the_challenge: {
    en: "accepts the challenge, let there be battle!",
    uk: "приймає виклик, нехай буде битва!",
  },
  does_not_want: {
    en: "does not want war! May our mighty neighbor find a grain of reason and think again. Until we receive confirmation of your words, not one of our warships will leave its dock.",
    uk: "не хоче війни! Нехай наш могутній сусід віднайде бодай краплю розуму й схаменеться. Доки ми не отримаємо підтвердження ваших слів, жоден наш бойовий корабель не вийде з доку.",
  },
  ask_for_military: {
    en: "[Ask for military aid]",
    uk: "[Просити військової допомоги]",
  },
  ask_for_mediation: {
    en: "[Ask for mediation to end the war]",
    uk: "[Просити посередництва в припиненні війни]",
  },
  mediate_an_end: {
    en: "[Mediate an end to the war]",
    uk: "[Посередництво в припиненні війни]",
  },
  given_the_situation: {
    en: "Given the situation in the Galaxy, we are forced to announce the start of hostilities.",
    uk: "З огляду на ситуацію в Галактиці ми змушені оголосити про початок бойових дій.",
  },
  we_agree_with_this: {
    en: "We agree with this interpretation of the treaty and accept your proposal.",
    uk: "Ми згодні з таким тлумаченням договору й приймаємо вашу пропозицію.",
  },
  relations_between_our: {
    en: "Relations between our peoples are rather complicated; we prefer to decline your proposal.",
    uk: "Стосунки між нашими народами досить складні, ми воліємо утриматися від вашої пропозиції.",
  },
  at_the_moment_we: {
    en: "At the moment we are not interested in concluding such a serious agreement.",
    uk: "Наразі ми не зацікавлені в укладенні такої серйозної угоди.",
  },
  the_extremely_aggressive: {
    en: "The extremely aggressive behavior of some star races pushes us to sign such an agreement. We agree to exchange information from deep-space early-warning stations, but no more than that.",
    uk: "Надзвичайно агресивна поведінка деяких зоряних рас підштовхує нас до підписання такої угоди. Ми згодні обмінюватися інформацією станцій далекого космічного оповіщення, але не більше.",
  },
  we_agree_to_exchange: {
    en: "We agree to exchange information from deep-space early-warning stations and to refuel your ships on our planets.",
    uk: "Ми згодні обмінюватися інформацією станцій далекого космічного оповіщення та заправляти ваші кораблі на наших планетах.",
  },
  we_agree_to_exchange_information: {
    en: "We agree to exchange information from deep-space early-warning stations and to repair and refuel your ships.",
    uk: "Ми згодні обмінюватися інформацією станцій далекого космічного оповіщення та ремонтувати й заправляти ваші кораблі.",
  },
  we_agree_to_exchange_information_from: {
    en: "We agree to exchange information from deep-space early-warning stations, to refuel and repair your ships on our planets, and to provide full military and economic assistance.",
    uk: "Ми згодні обмінюватися інформацією станцій далекого космічного оповіщення, заправляти й ремонтувати ваші кораблі на наших планетах та надавати всебічну військову й економічну допомогу.",
  },
  to_act_effectively: {
    en: "To act effectively against aggressive races, we propose that you conclude a strategic alliance, involving the exchange of information from deep-space early-warning stations and free movement of ships through each other's star systems.",
    uk: "Для ефективних дій проти агресивно налаштованих рас пропонуємо вам укласти стратегічний альянс, що передбачає обмін інформацією станцій далекого космічного оповіщення та вільне переміщення кораблів зоряними системами одне одного.",
  },
  accept_the_proposal: {
    en: "[Accept the proposal]",
    uk: "[Прийняти пропозицію]",
  },
  reject_the_proposal: {
    en: "[Reject the proposal]",
    uk: "[Відхилити пропозицію]",
  },
  to_act_effectively_against: {
    en: "To act effectively against aggressive races, we propose that you conclude a strategic alliance.",
    uk: "Для ефективних дій проти агресивно налаштованих рас пропонуємо вам укласти стратегічний альянс.",
  },
  the_extremely_tense: {
    en: "The extremely tense situation in the Galaxy does not allow us to scale back the presence of our armed forces.",
    uk: "Надзвичайно напружена ситуація в Галактиці не дозволяє нам скорочувати присутність наших збройних сил.",
  },
  our_military_fleet: {
    en: "Our military fleet is ready to repel any aggressor and serves only as a defensive instrument.",
    uk: "Наш військовий флот готовий дати відсіч будь-якому агресорові й виконує лише функцію оборонного інструмента.",
  },
  our_policy_of: {
    en: "Our policy of late has indeed been aggressive; in future we will make every effort to reduce our armed forces in the regions of space you are concerned about.",
    uk: "Наша політика останнім часом справді агресивна, надалі ми докладемо всіх зусиль, щоб скоротити збройні сили в цікавих вам районах космосу.",
  },
  our_state_has: {
    en: "Our state has enough potential to carry out its own scientific research.",
    uk: "Наша держава має достатній потенціал для проведення власних наукових досліджень.",
  },
  our_state_is: {
    en: "Our state is interested in your proposal and is ready to allocate resources for joint research.",
    uk: "Наша держава зацікавлена у вашій пропозиції й готова виділити ресурси для спільних досліджень.",
  },
  whom_do_you: { en: "Whom do you mean?", uk: "Кого ви маєте на увазі?" },
  we_fully_agree_with: {
    en: "We fully agree with your opinion.",
    uk: "Ми повністю згодні з вашою думкою.",
  },
  deserve_universal_condemnation: {
    en: "deserve universal condemnation.",
    uk: "заслуговують на загальне осудження.",
  },
  the_policy_of: {
    en: "The policy of our state is based on the principle of non-interference in the internal affairs of other races.",
    uk: "Політика нашої держави ґрунтується на принципі невтручання у внутрішні справи інших рас.",
  },
  our_opinion_is: {
    en: "Our opinion is completely the opposite. We believe that",
    uk: "Наша думка цілком протилежна. Нам здається, що",
  },
  show_excessive_tolerance: {
    en: "show excessive tolerance toward certain races.",
    uk: "виявляють надмірну терпимість до деяких рас.",
  },
  we_are_indeed: {
    en: "We are indeed extremely concerned by the actions of this race, but what do your interests have to do with it?",
    uk: "Ми справді вкрай занепокоєні діями цієї раси, але до чого тут ваші інтереси?",
  },
  our_interests_with: {
    en: "Our interests with this race do indeed overlap in some areas, but that does not affect our good-neighborly relations in the least.",
    uk: "Наші інтереси з цією расою справді перетинаються в деяких сферах діяльності, але це аніскільки не впливає на наші добросусідські стосунки.",
  },
  an_utterly_absurd: {
    en: "An utterly absurd suggestion.",
    uk: "Цілком абсурдне припущення.",
  },
  does_not_affect: {
    en: "does not affect our interests in any way.",
    uk: "жодним чином не зачіпає наших інтересів.",
  },
  there_has_been: {
    en: "There has been no more insulting proposal since the birth of the Galaxy! If this is a joke, it is utterly stupid, and if it is a challenge, our fleet is ready for large-scale hostilities!",
    uk: "Образливішої пропозиції не лунало від народження Галактики! Якщо це жарт, то він цілком дурний, а якщо це виклик, то наш флот готовий до широкомасштабних бойових дій!",
  },
  our_peoples_have: {
    en: "Our peoples have not yet reached the harmony in relations needed to unite. It will take many years before that can even be discussed! You are inclined to rush events.",
    uk: "Наші народи ще не досягли тієї гармонії у стосунках, щоб об'єднатися. Знадобляться багато років, щоб про це взагалі зайшла мова! Ви схильні квапити події.",
  },
  yes_the_time: {
    en: "Yes, the time has come for our two great peoples to join forces to achieve peace throughout the explored part of the Galaxy!",
    uk: "Так, настав час нашим двом великим народам об'єднати зусилля для досягнення миру в усій освоєній частині Галактики!",
  },
  we_propose_that: {
    en: "We propose that you conclude a treaty on scientific and economic cooperation between our races.",
    uk: "Пропонуємо вам укласти договір про наукову й економічну співпрацю між нашими расами.",
  },
  to_act_effectively_against_aggressive: {
    en: "To act effectively against aggressive races, we propose that you conclude a strategic agreement on military cooperation",
    uk: "Для ефективних дій проти агресивно налаштованих рас пропонуємо вам укласти стратегічну угоду про військову співпрацю",
  },
  we_propose_to: {
    en: "We propose to extend the scope of our strategic agreement on military cooperation",
    uk: "Пропонуємо розширити рамки нашої стратегічної угоди про військову співпрацю",
  },
  break_the_military: {
    en: "[Break the military agreement]",
    uk: "[Розірвати військову угоду]",
  },
  end_the_allied: {
    en: "[End the allied relationship]",
    uk: "[Припинити союзницькі стосунки]",
  },
  we_propose_that_you: {
    en: "We propose that you stop every manifestation of aggressive policy in free space.",
    uk: "Пропонуємо вам припинити будь-які прояви агресивної політики у вільному космосі.",
  },
  to_speed_up: {
    en: "To speed up scientific research, we propose that we combine our efforts in various areas of scientific and technical progress.",
    uk: "Для якнайшвидшого просування наукових пошуків пропонуємо об'єднати наші зусилля в різних напрямках науково-технічного прогресу.",
  },
  stop_joint_scientific: {
    en: "[Stop joint scientific research]",
    uk: "[Припинити спільні наукові дослідження]",
  },
  we_would_like: {
    en: "We would like to draw your attention to the aggressive policy pursued by other races.",
    uk: "Ми хотіли б звернути вашу увагу на агресивну політику, яку проводять інші раси.",
  },
  it_seems_to: {
    en: "It seems to us that some other races threaten not only our interests but yours as well!",
    uk: "Нам здається, що деякі інші раси загрожують не лише нашим, а й вашим інтересам!",
  },
  in_the_favorable: {
    en: "In the favorable atmosphere of mutual understanding and friendship between our peoples, we propose the earliest possible merger of our states into a single equal state!",
    uk: "За сприятливої атмосфери взаєморозуміння й дружби між нашими народами ми пропонуємо якнайшвидше об'єднання наших держав в єдину рівноправну державу!",
  },
  loan_size_tons: { en: "Loan size, tons:", uk: "Розмір позики, тонн:" },
  plus_1000_tons: { en: "+1000 tons", uk: "+1000 тонн" },
  plus_100_tons: { en: "+100 tons", uk: "+100 тонн" },
  plus_10_tons: { en: "+10 tons", uk: "+10 тонн" },
  minus_1000_tons: { en: "-1000 tons", uk: "-1000 тонн" },
  minus_100_tons: { en: "-100 tons", uk: "-100 тонн" },
  minus_10_tons: { en: "-10 tons", uk: "-10 тонн" },
  our_banks_are: {
    en: "Our banks are willing to give you a loan for 50 years at",
    uk: "Наші банки готові видати вам кредит на 50 років під",
  },
  per_year_with: {
    en: "% per year, with annual payments.",
    uk: "% річних, зі щорічними виплатами.",
  },
  resources_transferred: {
    en: "Resources transferred.",
    uk: "Ресурси переказано.",
  },
  at_the_moment_our: {
    en: "At the moment our economy does not have such large reserves of the mineral you named.",
    uk: "Наразі наша економіка не має таких великих запасів указаного вами мінералу.",
  },
  resources_returned: { en: "Resources returned.", uk: "Ресурси повернуто." },
  choose_a_ship: { en: "Choose a ship class", uk: "Оберіть клас корабля" },
  choose_a_design: {
    en: "Choose a design of class",
    uk: "Оберіть проєкт класу",
  },
  minimum_order_completion: {
    en: "Minimum order completion time, months:",
    uk: "Мінімальний час виконання замовлення, міс.:",
  },
  required_resources_n: {
    en: "Required resources\\n",
    uk: "Потрібні ресурси\\n",
  },
  tons: { en: ", tons:", uk: ", тонн:" },
  minus_not_enough: {
    en: "- not enough resources!\\n",
    uk: "- не вистачає ресурсів!\\n",
  },
  place_an_order: { en: "[Place an order]", uk: "[Зробити замовлення]" },
  our_industrial_system: {
    en: "Our industrial system is ready to take a reasonable part in your projects.",
    uk: "Наша індустріальна система готова взяти посильну участь у ваших проєктах.",
  },
  i_deeply_regret: {
    en: "I deeply regret it, but our industry is currently busy with important state orders and cannot give you substantial help.",
    uk: "Дуже шкодую, але наша індустрія наразі зайнята важливими державними замовленнями й не може надати вам вагому допомогу.",
  },
  we_ask_you: {
    en: "We ask you to grant a loan of N tons of burmiton at interest.",
    uk: "Просимо вас надати кредит у розмірі N тонн бурмітону під відсоток.",
  },
  we_ask_you_to: {
    en: "We ask you to grant a loan of N tons of riidium at interest.",
    uk: "Просимо вас надати кредит у розмірі N тонн рідіуму під відсоток.",
  },
  we_are_ready: {
    en: "We are ready to repay the loan early.",
    uk: "Ми готові достроково погасити кредит.",
  },
  due_to_a: {
    en: "Due to a lack of production capacity, we ask you to place a number of orders at your factories.",
    uk: "Через брак виробничих потужностей просимо розмістити низку замовлень на ваших заводах.",
  },
  military_attach: { en: "Military Attaché.", uk: "Військовий аташе." },
  politics: { en: "Politics.", uk: "Політика." },
  economy: { en: "Economy.", uk: "Економіка." },
  end_the_negotiations: {
    en: "End the negotiations.",
    uk: "Закінчити переговори.",
  },
  admits_defeat_and: {
    en: "admits defeat and calls on",
    uk: "визнає свою поразку й закликає",
  },
  to_end_the: {
    en: "to end the military actions!",
    uk: "припинити військові дії!",
  },
  may_all_the: {
    en: "May all the gods and the gods of gods keep you,",
    uk: "Нехай бережуть тебе,",
  },
  all_the_gods: {
    en: ", all the gods and the gods of gods! Truly your magnanimity knows no bounds. Let word of peace between our great peoples spread across the whole Galaxy.",
    uk: ", всі боги й боги богів! Воістину твоя великодушність не знає меж. Нехай по всій Галактиці рознесеться звістка про мир між нашими великими народами.",
  },
  you_are_cruel: {
    en: "You are cruel and greedy,",
    uk: "Ти жорстокий і жадібний,",
  },
  but_the_future: { en: ". But the future of", uk: ". Але майбутнє" },
  is_worth_far: {
    en: "is worth far more than the exorbitant price you ask. So be it as you have said!",
    uk: "варте куди більше за ту непомірну ціну, яку ти просиш. Нехай буде так, як ти сказав!",
  },
  sooner_will_planets: {
    en: "Sooner will planets fall from the skies, and a Dril understand the meaning of the word honor, than we agree to such a humiliating deal. You will yet taste the righteous wrath of",
    uk: "Швидше планети зійдуть з небес, а дрил збагне значення слова честь, ніж ми погодимося на таку принизливу угоду. Ти ще скуштуєш праведного гніву",
  },
  cursed_be_the: {
    en: "Cursed be the land that bore you,",
    uk: "Будь проклята земля, що тебе породила,",
  },
  may_your_children: {
    en: "May your children rot in their mothers' wombs! Our great people accept the challenge!",
    uk: "Нехай твої діти згниють у лонах матерів! Наш великий народ приймає виклик!",
  },
  we_bear_no: {
    en: "We bear no ill will toward our star brothers. May this regrettable incident serve as a lesson to the whole Galaxy! We are withdrawing our warships from the colonies of",
    uk: "Ми не тримаємо зла на наших зоряних братів. Нехай цей сумний випадок послужить уроком усій Галактиці! Ми відводимо бойові кораблі від колоній",
  },
  we_will_cease: {
    en: "We will cease hostilities on one condition: all colonies blockaded by our fleet must be handed over at once to representatives of",
    uk: "Ми припинимо бойові дії за однієї умови: усі блоковані нашим флотом колонії мають бути негайно передані представникам",
  },
  as_compensation_for: {
    en: "as compensation for the damage the war has done to our state.",
    uk: "як відшкодування збитків, завданих війною нашій державі.",
  },
  to_protect_ourselves: {
    en: "To protect ourselves from further encroachments by",
    uk: "Щоб надалі оградити нас від зазіхань з боку",
  },
  the_government_of: { en: ", the government of", uk: ", уряд" },
  imposes_a_ban: {
    en: "imposes a ban on producing within the territory of",
    uk: "накладає заборону на виробництво в межах",
  },
  ships_of_a: {
    en: "ships of a class above corvette and demands the destruction of all large starships",
    uk: "кораблів класом вище за корвет і вимагає знищити всі великі зорельоти",
  },
  we_do_not: {
    en: "We do not want peace! Only war to the victorious end, to drive the very spirit of",
    uk: "Ми не хочемо миру! Лише війна до переможного кінця, щоб вигнати з Галактики сам дух",
  },
  is_at_war: { en: "is at war with", uk: "воює з" },
  and_is_suffering: {
    en: "and is suffering heavy losses. We ask",
    uk: "і зазнає важких втрат. Ми просимо",
  },
  to_support_us: {
    en: "to support us in this war!",
    uk: "підтримати нас у цій війні!",
  },
  will_not_forget: {
    en: "will not forget who helped us in these hard times!",
    uk: "не забуде, хто допоміг нам у ці важкі часи!",
  },
  agree_2: { en: "[agree]", uk: "[згода]" },
  refuse_2: { en: "[refuse]", uk: "[відмова]" },
  our_worst_enemies: {
    en: "Our worst enemies,",
    uk: "Наші найлютіші вороги -",
  },
  are_your_allies: {
    en: ", are your allies. Break off all relations with them at once, or our alliance will come to an end!",
    uk: ", є вашими союзниками. Негайно розірвіть з ними будь-які стосунки, інакше нашому союзу прийде кінець!",
  },
  break_the_alliance: {
    en: "Break the alliance with",
    uk: "Розірвати союз із",
  },
  reject_the_proposal_2: {
    en: "Reject the proposal",
    uk: "Відхилити пропозицію",
  },
  we_have_nothing_to: {
    en: "We have nothing to talk about with you, vermin. Your wild kind must be destroyed!",
    uk: "Нам нема про що говорити з тобою, паскудо. Твій дикий рід має бути знищений!",
  },
  on_your_knees: {
    en: "On your knees before the Great Ones, vermin!",
    uk: "На коліна перед Великими, паскудо!",
  },
  the_great_ones: {
    en: "The Great Ones will hear you,",
    uk: "Великі вислухають тебе,",
  },
  the_great_ones_greet: {
    en: "The Great Ones greet you,",
    uk: "Великі вітають тебе,",
  },
  the_great_ones_greet_our: {
    en: "The Great Ones greet our good neighbor.",
    uk: "Великі вітають нашого доброго сусіда.",
  },
  the_great_ones_greet_our_good: {
    en: "The Great Ones greet our good ally and neighbor.",
    uk: "Великі вітають нашого доброго союзника й сусіда.",
  },
  to_the_great: {
    en: "To the Great Ones we cry out in supplication! We humbly ask you to withdraw your mighty fleet from our colonies, and we admit our defeat.",
    uk: "До Великих волаємо ми з благанням! Покірно просимо відвести свій могутній флот від наших колоній і визнаємо свою поразку.",
  },
  the_great_ones_accept: {
    en: "The Great Ones accept your plea,",
    uk: "Великі приймають твоє прохання,",
  },
  the_mighty_fleet: {
    en: ". The mighty fleet will lift the blockade of your colonies in six galactic hours. May your descendants' descendants,",
    uk: ". Могутній флот зніме блокаду твоїх колоній за шість галактичних годин. Нехай нащадки твоїх нащадків,",
  },
  remember_the_lesson: {
    en: ", remember the lesson of the Great Ones!",
    uk: ", пам'ятають урок Великих!",
  },
  but_as_a_token: {
    en: ". But as a token of reconciliation they want all the colonies blockaded by the mighty Sharatar fleet. Let no one doubt the justice of the decision of the Great Ones.",
    uk: ". Але на знак примирення вони хочуть отримати всі колонії, блоковані могутнім шаратарським флотом. Нехай ніхто не засумнівається у справедливості рішення Великих.",
  },
  but_they_impose: {
    en: ". But they impose a strictest ban on building ships larger than a corvette, and demand that all existing ones be destroyed! Let those who broke this law be punished!",
    uk: ". Але вони накладають найсуворішу заборону на будівництво кораблів більших за корвет і вимагають знищити всі наявні! Нехай будуть покарані ті, хто порушив цей закон!",
  },
  you_are_stupid_and: {
    en: ", you are stupid and aggressive by nature! Creatures like you have no place in free space! The fleet of the Great Ones will begin bombarding your colonies right now, to wipe out your wild kind forever!",
    uk: ", ти дурний і агресивний від природи! Таким створінням, як ти, немає місця у вільному космосі! Флот Великих почне бомбардування твоїх колоній негайно, щоб назавжди знищити твій дикий рід!",
  },
  halt_vermin_you: {
    en: "Halt, vermin! You are within the borders of the Great Sharatar Empire, whose might eclipses the stars! What do you seek in infinity, space vermin?",
    uk: "Стій, паскудо! Ти в межах Великої Шаратарської Імперії, що своєю могутністю затьмарює зорі! Чого шукаєш ти в безкрайості, космічна паскудо?",
  },
  it_is_not: {
    en: "It is not vermin but the captain of a rapid response fleet speaking with you, you rabid dog",
    uk: "З тобою, скажена собако, говорить не паскуда, а капітан флоту швидкого реагування",
  },
  how_dare_you: {
    en: "How dare you ask to meet the Greatest, whom no mortal may behold. Your insolence knows no bounds, and your stupidity overflows the cup of our patience. The Lowest of the Great Ones will honor you with his presence and receive your gifts.",
    uk: "Як смієш ти просити про зустріч із Величнішим, на якого не може дивитися жоден смертний. Твоя зухвалість не знає меж, а твоя дурість переповнює чашу нашого терпіння. Найнижчий із Великих обдарує тебе своєю присутністю й прийме дари.",
  },
  your_behavior_is: {
    en: "Your behavior is provocative. To act this way with the Great Ones one must be Great. Which you are not! But your stupidity is forgivable, for a savage cannot grasp even a crumb of the grandeur of the Sharatar empire. Let your envoys come.",
    uk: "Твоя поведінка зухвала. Щоб так поводитися з Великими, треба бути Великим. Яким ти не є! Але твоя дурість вибачна, бо дикун не може збагнути й крихти величі імперії Шаратарів. Нехай прийдуть твої посланці.",
  },
  how_dare_you_touch: {
    en: "How dare you touch with your filthy tongue the forefathers of the Great Ones and the Greatest himself! I await you at the asteroid belt in an hour, to tear out your foul tongue!",
    uk: "Як смієш ти торкатися своїм брудним язиком прабатьків Великих і самого Величнішого! Чекаю на тебе біля поясу астероїдів за годину, щоб вирвати твій паскудний язик!",
  },
  only_a_coward: {
    en: "Only a coward utters insults while sitting in a ship above a defenseless planet! We shall see whether you are as bold before the invincible Sharatar Fleet!",
    uk: "Лише боягуз вимовляє образи, перебуваючи в кораблі над беззахисною планетою! Побачимо, чи будеш ти таким самим зухвалим перед обличчям непереможного шаратарського флоту!",
  },
  who_are_you: {
    en: "Who are you, vermin? What galactic current carried you here? Envoys of the mighty Sharatar empire are here. The Great Ones demand an answer at once, vermin!",
    uk: "Хто ти, паскудо? Яка галактична течія занесла тебе сюди? Посланці могутньої Шаратарської імперії тут. Великі вимагають відповіді негайно, паскудо!",
  },
  i_repeat_it: {
    en: "I repeat! It is not vermin but the commander of the planetary defense forces speaking with you, dog!",
    uk: "Повторюю! З тобою, псе, говорить не паскуда, а командувач силами планетарної оборони!",
  },
  how_dare_you_ask: {
    en: ", how dare you ask to meet the Greatest of the Great! A creature unworthy of a breath from his blessed lungs! Only the incurable stupidity and savagery of your kind saves you from immediate retribution! The Lowest of the Great Ones will honor you with his presence and receive your gifts.",
    uk: ", як смієш ти просити про зустріч із Величнішим із Великих! Створіння, негідне видиху з його благословенних легенів! Лише невиліковна дурість і дикість таких, як ти, рятує тебе від негайної розплати! Найнижчий із Великих обдарує тебе своєю присутністю й прийме дари.",
  },
  the_great_ones_are: {
    en: "The Great Ones are glad to hear your assurances. Pray to your gods and rejoice at the arrival of the mighty fleet of the Sharatar empire! The Lowest of the Great Ones has set a meeting for you. Wait obediently.",
    uk: "Великі раді чути ваші запевнення. Моліться своїм богам і радійте прибуттю могутнього флоту Шаратарської імперії! Зустріч вам призначив Найнижчий із Великих. Чекайте покірно.",
  },
  ah_a_bald: {
    en: "Ah! A bald monkey from the Logan anomaly! With your foul tongue, unworthy of touching a Dril's heels, you insult me, which means you challenge me! I await you on the outskirts of that vile system in a galactic hour. There I will shove your foul tongue into the nozzles of my energy guns.",
    uk: "А! Лиса мавпа з Логанської аномалії! Своїм мерзенним язиком, негідним торкатися п'ят дрила, ти ображаєш мене, а отже, кидаєш виклик! На околиці цієї паскудної системи чекаю на тебе за галактичну годину. Там я запхну твій паскудний язик у сопла моїх енергетичних гармат.",
  },
  cowardly_monkey_you: {
    en: "Cowardly monkey! You are brave only at flapping your dirty tongue. I will gladly scatter your ashes across the galaxy, but first the Lowest of the Great Ones will talk to you.",
    uk: "Боягузлива мавпо! Ти смілива лише тріпати своїм брудним язиком. З превеликим задоволенням я розвію твій попіл по всій галактиці, але спершу з тобою поговорить Найнижчий із Великих.",
  },
  you_are_a: {
    en: "You are a brave warrior! I am ready to exchange family collars with you, and I will arrange a meeting for you with the Middle of the Great Ones!",
    uk: "Ти хоробрий воїн! Я готовий обмінятися з тобою родинними нашийниками й влаштую тобі зустріч із Середнім із Великих!",
  },
  the_great_ones_request: {
    en: "The Great Ones request a meeting with you,",
    uk: "Великі просять про зустріч із тобою,",
  },
  to_make_peace: {
    en: ", to make peace between our peoples. We humbly await your envoys and trust in your magnanimity!",
    uk: ", щоб укласти мир між нашими народами. Смиренно чекаємо на твоїх послів і уповаємо на твою великодушність!",
  },
  sharatars_ncat_people: {
    en: "SHARATARS\\nCat people. Four-fingered creatures with feline habits and a human appearance; apart from soft short fur of every colouring over the whole body and a vestigial tail, they are no different from humans. Incredibly cunning and treacherous, utterly unpredictable and aggressive. Never trust the word given by a Sharatar diplomat. The Sharatars have one of the most formidable star fleets.",
    uk: "ШАРАТАРИ\\nЛюди-коти. Чотирипалі створіння з котячими звичками й людською зовнішністю: якщо не зважати на м'яку коротку шерстку всіляких забарвлень по всьому тілу та атрофований хвіст, вони нічим не відрізняються від людини. Неймовірно хитрі й підступні, абсолютно непередбачувані та агресивні. Ніколи не вірте слову, даному шаратарським дипломатом. Шаратари мають один із наймогутніших зоряних флотів.",
  },
  attention_the_control: {
    en: "Attention! The control post of the Erian Empire is hailing an unknown ship! You are in the zone of vital interests of the mighty Erian state.",
    uk: "Увага! Контрольний пост Еріанської імперії запитує невідомий корабель! Ви перебуваєте в зоні життєвих інтересів могутньої Еріанської держави.",
  },
  we_spit_on: {
    en: "We spit on your post, get your chief on the line! Our plenipotentiary ambassador will talk to him!",
    uk: "Плювати ми хотіли на ваш пост, а ну давайте вашого головного на зв'язок! З ним говоритиме наш повноважний посол!",
  },
  we_have_heard: {
    en: "! We have heard much about you, both bad and good. Our government will consider your proposal. Meanwhile an Erian armed forces security officer will keep in contact with you.",
    uk: "! Ми багато чули про вас і погане, і хороше. Наш уряд розгляне вашу пропозицію. Поки що з вами на зв'язку буде офіцер безпеки Еріанських збройних сил.",
  },
  the_erian_government: {
    en: "! The Erian government is glad to meet brothers from a distant corner of the universe. We eagerly await your envoys aboard the King's personal cruiser.",
    uk: "! Еріанський уряд радий зустрічі з братами з далекого куточка всесвіту. Ми з нетерпінням чекаємо на ваших посланців на борту особистого крейсера Короля.",
  },
  we_do_not_know: {
    en: "We do not know what galactic dump your delegation came from, but it clearly never had a lesson in good manners. Let the divine judgment of providence and a ritual galactic duel decide which of us is right!",
    uk: "Ми не знаємо, з якого галактичного смітника прибула ваша делегація, але уроків гарних манер вона явно не отримувала. Нехай божественний суд провидіння та ритуальна галактична дуель вирішать, хто з нас правий!",
  },
  we_cannot_answer: {
    en: "We cannot answer your filthy words with immediate action, but we promise to spread the word across the Galaxy about what savages these",
    uk: "Ми не можемо відповісти негайною дією на ваші брудні слова, але обіцяємо рознести по всій Галактиці чутку про те, які дикуни ці",
  },
  our_ship_belongs: {
    en: "?! Our ship belongs to the Erian Empire! We have heard much about you, both bad and good! The Emperor's representative is here, awaiting a meeting with your government.",
    uk: "?! Наш корабель належить Еріанській імперії! Ми багато чули про вас і погане, і хороше! Тут представник Імператора, він чекає на зустріч з вашим урядом.",
  },
  you_have_ten: {
    en: "You have ten galactic minutes to leave this system, after which you will taste the plasma of our orbital platforms!",
    uk: "У вас є десять галактичних хвилин, щоб залишити цю систему, після чого ви скуштуєте плазми наших орбітальних платформ!",
  },
  we_are_glad_to_hear: {
    en: "We are glad to hear such words in so remote a corner of the Galaxy! The Emperor's representative is already on his way to you. Wait with humility!",
    uk: "Ми раді почути такі слова в такому віддаленому куточку Галактики! Представник імператора вже летить до вас. Чекайте зі смиренням!",
  },
  the_erian_empire: {
    en: "The Erian Empire is glad to find a friendly race in so distant a part of the Galaxy. We hope your thoughts hold as much good sense as your words.",
    uk: "Еріанська імперія рада знайти в такій віддаленій частині Галактики дружню расу. Сподіваємося, що у ваших думках стільки ж здорового глузду, як і у ваших словах.",
  },
  ah_vile_space: {
    en: "Ah! Vile space jellyfish! You dare threaten the Emperor's representative. In a galactic hour I await your representative at the asteroid belt for a ceremonial duel.",
    uk: "А! Мерзенні космічні медузи! Ви смієте погрожувати представникові імператора. За галактичну годину чекаю на вашого представника біля поясу астероїдів на урочисту дуель.",
  },
  what_else_is: {
    en: "What else is there to say to a worthless, pitiful windbag. We will hear you, but the meeting will be short!",
    uk: "Про що ще можна говорити з базікою, нікчемним і жалюгідним. Ми вислухаємо вас, але зустріч буде короткою!",
  },
  you_are_strong: {
    en: "! You are strong and brave fighters! Let us sit down at the negotiating table and solve all our problems there!",
    uk: "! Ви сильні й хоробрі бійці! Сядьмо за стіл переговорів і розв'яжемо там усі наші проблеми!",
  },
  erians_ngreen_skinned: {
    en: "ERIANS\\nGreen-skinned humanoids with pronounced chameleon abilities, from emerald green when frightened to pale lettuce green when aggressive. Even the most experienced Erian diplomats struggle to hide this natural defect, rooted in the distant past of this peace-loving people. So during negotiations with an Erian it is worth watching closely for the reaction in their changing colour.",
    uk: "ЕРІАНЦІ\\nЗеленошкірі гуманоїди з яскраво вираженими здібностями хамелеона. Від смарагдово-зеленого кольору в стані переляку до блідо-салатового в агресивному стані. Навіть найдосвідченішим еріанським дипломатам насилу вдається приховувати цей природний дефект, що сягає корінням у далеке минуле цього миролюбного народу. Тому під час переговорів з еріанцем варто уважно стежити за його реакцією за зміною забарвлення.",
  },
  ump: { en: "Ump!", uk: "Ум-п!" },
  ump_speak: { en: "Ump! Speak!", uk: "Ум-п! Говори!" },
  ump_hello: { en: "Ump! Hello,", uk: "Ум-п! Привіт," },
  ump_ump_we: {
    en: "Ump! Ump! We are glad of you,",
    uk: "Ум-п! Ум-п! Ми раді тобі,",
  },
  ump_ally: { en: "Ump! Ally!", uk: "Ум-п! Союзник!" },
  we_appeal_to: {
    en: "We appeal to the mercy of the Duke of the Drils and ask the Drils to stop the conquest and withdraw their fleet from our borders! We admit defeat!",
    uk: "Ми взиваємо до милосердя Герцога Дрильського й просимо Дрілів зупинити завоювання та відвести флот від наших кордонів! Ми визнаємо свою поразку!",
  },
  ump_we_somehow: {
    en: "Ump! We somehow did not get it. You want to stop the conquest? Then what are we supposed to do?",
    uk: "Ум-п! Ми чогось не вкурили. Ти хочеш припинити завоювання? А нам тоді що робити?",
  },
  ump_the_duke: {
    en: "Ump! The Duke of the Drils agrees, but he wants all the colonies blockaded by his fleet.",
    uk: "Ум-п! Герцог Дрильський згоден, але він хоче отримати всі колонії, блоковані його флотом.",
  },
  ump_we_do: {
    en: "Ump! We do not know what mercy is! From this moment we forbid you to build ships larger than a corvette, and all existing ones must be destroyed.",
    uk: "Ум-п! Ми не знаємо, що таке милосердя! Відтепер ми забороняємо вам будувати кораблі більші за корвет, а всі наявні мають бути знищені.",
  },
  ump_we_are: {
    en: "Ump! We are recalling our fleet.",
    uk: "Ум-п! Ми відкликаємо свій флот.",
  },
  ump_you_signed: {
    en: "Ump! You signed your own death sentence the moment you addressed the Duke of the Drils disrespectfully! By the way, what does 'greed' mean?",
    uk: "Ум-п! Ти підписав собі смертний вирок у ту мить, коли непошанно звернувся до Герцога Дрильського! До речі, а що означає 'жадібність'?",
  },
  ump_the_duke_of: {
    en: "Ump! The Duke of the Drils has changed his mind! He decided he is tired of fighting. We will never attack you again, we promise.",
    uk: "Ум-п! Герцог Дрильський передумав! Він вирішив, що втомився воювати. Ми більше ніколи на вас не нападемо, обіцяємо.",
  },
  ump_how_great: {
    en: "Ump! How great that you believed our promises! Let us think of our conflict as a little misunderstanding...",
    uk: "Ум-п! Як чудово, що ти повірив нашим обіцянкам! Давай вважати наш конфлікт маленьким непорозумінням...",
  },
  ump_ump_ump: {
    en: "Ump! Ump! Ump! Ump! Curse you! But we have no way out, we agree.",
    uk: "Ум-п! Ум-п! Ум-п! Ум-п! Будь ти проклятий! Але в нас немає виходу, ми згодні.",
  },
  ump_we_cannot: {
    en: "Ump! We cannot decide on such a thing without thinking first! Let us fight some more while we think.",
    uk: "Ум-п! Ми не можемо вирішитися на таке, не подумавши! Давай ще повоюємо, поки думаємо.",
  },
  ump_who_is: {
    en: "Ump! Who is that flying to us?! That someone must be punished at once! Hey, Someone, stop immediately. The Duke of the Drils will speak with you.",
    uk: "Ум-п! Хто це до нас летить?! Цього когось треба негайно покарати! Агов, Хтось, зупинись негайно. З тобою говоритиме Герцог Дрильський.",
  },
  we_will_fly: {
    en: "We will fly closer now and see who punishes whom!",
    uk: "Зараз ми підлетимо ближче й подивимося, хто кого покарає!",
  },
  ump_2: { en: "Ump,", uk: "Ум-п," },
  we_like_gifts: {
    en: "! We like gifts. Perhaps we will spare you a few minutes. We, the Duke of the Drils, and our retinue await you!",
    uk: "! Нам подобаються подарунки. Мабуть, ми приділимо вам кілька хвилин. Ми, Герцог Дрильський, зі своєю свитою чекаємо на вас!",
  },
  ump_we_have: {
    en: "Ump! We have no brothers... and no sisters either. We are alone in the universe, but we will hear you,",
    uk: "Ум-п! У нас немає братів... і сестер у нас теж немає. Ми самі у всесвіті, але ми вислухаємо вас,",
  },
  ump_this_someone: {
    en: "Ump! This someone is very fearsome. But we shall see him in action. Let there be a sacred duel!",
    uk: "Ум-п! Цей хтось дуже грізний. Але ми подивимося на нього в ділі. Нехай буде священна дуель!",
  },
  ump_ump_ump_pity: {
    en: "Ump! Ump! Ump! Pity our mighty starships are not here! When you meet our fleet, do not forget to remind it that His Dukedom is offended by your disobedience and insolence!",
    uk: "Ум-п! Ум-п! Ум-п! Шкода, що тут немає наших могутніх зорельотів! Коли зустрінешся з нашим флотом, не забудь нагадати, що Його Герцогство ображене твоєю непокорою і зухвалістю!",
  },
  ump_someone_is: {
    en: "Ump! Someone is talking to us! Someone with a very strange name.",
    uk: "Ум-п! Хтось з нами говорить! Хтось з дуже дивною назвою.",
  },
  ump_perhaps_we: {
    en: "Ump! Perhaps we are glad to greet you too, but we do not know yet. We will think about it at leisure!",
    uk: "Ум-п! Мабуть, ми теж раді вас вітати, але поки що цього не знаємо. Ми подумаємо на дозвіллі!",
  },
  ump_we_do_not: {
    en: "Ump! We do not know what sincere feelings or trust are. We are alone in the universe. But we will talk with you.",
    uk: "Ум-п! Ми не знаємо, що таке щирі почуття й що таке довіра. Ми самі у всесвіті. Але ми говоритимемо з вами.",
  },
  ump_it_seems: {
    en: "Ump! It seems to us we are being threatened, but we are not afraid! We are very mighty and dangerous, we will take revenge, because we are also vengeful. Let us have a sacred duel!",
    uk: "Ум-п! Нам здається, нам погрожують, але ми не боїмося! Ми дуже могутні й небезпечні, ми помстимося, бо ми ще й злопам'ятні. Давайте влаштуємо священну дуель!",
  },
  ump_this_someone_is: {
    en: "Ump! This someone is very pitiful. We will not waste many words on him.",
    uk: "Ум-п! Цей хтось дуже жалюгідний. Ми не будемо з ним особливо розводитися.",
  },
  ump_you_fight: {
    en: "Ump! You fight well, but believe us, we let you win. We played to lose, so to speak.",
    uk: "Ум-п! Ти чудово б'єшся, але повір, ми тобі піддалися. Зіграли, так би мовити, в поддавки.",
  },
  ump_agreed: { en: "Ump! Agreed.", uk: "Ум-п! Згодні." },
  ump_we_did: {
    en: "Ump! We did not understand what you mean, but we do not agree!",
    uk: "Ум-п! Ми не зрозуміли, про що ти, але ми не згодні!",
  },
  ump_we_want: {
    en: "Ump! We want this, to cooperate! To conclude a strategic alliance, or whatever it is called!",
    uk: "Ум-п! Хочемо цього, співпрацювати! Укласти стратегічний альянс, чи як там це називається!",
  },
  drils_na_dim: {
    en: "DRILS\\nA dim-witted race somewhat resembling a cross between a bulldog and a rhinoceros. Extremely aggressive and touchy. The Drils would most likely never have reached open space were it not for a fateful accident. In 1100 BNE a mid-class Sharatar military starship crashed above their home planet; after killing the crew the Drils took possession of the alien technology. Over the centuries they never learned to build ships larger than a frigate, but thanks to constant raids on the border worlds of other civilisations the Drils manage to maintain their level of scientific development. During the First Galactic War the Drils actively expanded their territorial influence, but after the defeat at Betelgeuse they gave up all captured worlds, betrayed their Logan allies and passed under the protection of the Great Erian Kingdom. Dril diplomacy rests on three pillars: flattery, treachery, threats.",
    uk: "ДРІЛИ\\nТупувата раса, чимось схожа на суміш бульдога з носорогом. Надзвичайно агресивні й образливі. Дріли, швидше за все, ніколи не вийшли б у відкритий космос, якби не фатальна випадковість. Тисячу сто років до Нової ери над їхньою рідною планетою зазнав аварії шаратарський військовий зореліт середнього класу - перебивши екіпаж, дріли заволоділи інопланетною технологією. За минулі століття вони так і не навчилися будувати кораблі більші за фрегат, але завдяки постійним нападам на прикордонні світи інших цивілізацій дрілам вдається підтримувати рівень наукового розвитку. Під час Першої Галактичної війни дріли активно нарощували свій територіальний вплив, але після поразки біля Бетельгейзе відмовилися від усіх захоплених світів, зрадили своїх Логанських союзників і перейшли під заступництво Великого Еріанського Королівства. Дипломатія дрілів стоїть на трьох стовпах: лестощі, зрада, погрози.",
  },
  representatives_of_the: {
    en: "Representatives of the Gavaken Army are ready to sign the Act of your unconditional surrender!",
    uk: "Представники Гавакенської Армії готові підписати Акт вашої беззастережної капітуляції!",
  },
  we_are_happy: {
    en: "We are happy that our peoples bear no malice toward each other!",
    uk: "Ми щасливі, що наші народи не мають злості одне на одного!",
  },
  in_view_of: {
    en: "In view of your statement, the Armed Forces of Gavakenia have been ordered to suppress all pockets of resistance!",
    uk: "У зв'язку з вашою заявою Збройним Силам Гавакенії віддано наказ придушити всі осередки опору!",
  },
  the_gavakens_are: {
    en: "The Gavakens are grateful to you for the lesson! Now we know the enemy has weapons too!",
    uk: "Гавакени вдячні тобі за викладений урок! Тепер ми знаємо, що в супротивника теж є зброя!",
  },
  no_one_can: {
    en: "No one can clip the wings of the Gavakens! We will fight to the end!",
    uk: "Ніхто не зможе підрізати крила Гавакенам! Ми битимемося до кінця!",
  },
  the_day_we: {
    en: "The day we met such a cruel nation will be cursed for every Gavaken!",
    uk: "День, коли ми зустріли таку жорстоку націю, буде проклятий для кожного Гавакена!",
  },
  the_commander_speaks: {
    en: "The Commander speaks! This territory is under the control of the Gavaken armed forces. Identify yourself or you will be attacked at once!",
    uk: "Говорить Командувач! Ця територія перебуває під контролем Гавакенських збройних сил. Назвіться, або вас буде негайно атаковано!",
  },
  we_are_subjects: {
    en: "We are subjects of a great state and your threats are a waste of time. Connect us with your government at once!",
    uk: "Ми піддані великої держави, і ваші погрози - марна трата часу. Негайно зв'яжіть нас із вашим урядом!",
  },
  prepare_to_receive: {
    en: "Prepare to receive a customs team aboard. Any attempt to hinder our actions will be regarded as an act of aggression.",
    uk: "Приготуйтеся прийняти на борт митну групу. Будь-яка спроба перешкодити нашим діям розцінюватиметься як акт агресії.",
  },
  your_manners_are: {
    en: "Your manners are disgusting! We have the honor to attack you!",
    uk: "Ваші манери огидні! Ми маємо честь атакувати вас!",
  },
  your_manners_are_disgusting: {
    en: "Your manners are disgusting! We do not wish to deal with the likes of you!",
    uk: "Ваші манери огидні! Ми не бажаємо мати справи з такими, як ви!",
  },
  the_commander_of: {
    en: "The Commander of the armed forces of Gavakenia speaks! At the moment our battle fleet is conducting maneuvers in this sector of the Galaxy.",
    uk: "Говорить Командувач збройних сил Гавакенії! Наразі наш бойовий флот проводить маневри в цьому секторі Галактики.",
  },
  be_advised_that: {
    en: "Be advised that any aggressive action against Gavakenian ships will be construed as an act of treacherous attack!",
    uk: "Прийміть до відома: будь-які агресивні дії щодо кораблів Гавакенії буде витлумачено як акт віроломного нападу!",
  },
  your_threat_shows: {
    en: "Your threat shows that the Gavaken fleet was right to hold maneuvers in this sector. We attack you!",
    uk: "Ваша погроза свідчить, що Гавакенський флот проводив маневри в цьому секторі недарма. Ми атакуємо вас!",
  },
  any_rudeness_must: {
    en: "Any rudeness must be backed by the power of guns!",
    uk: "Будь-яка грубість має бути підкріплена міццю гармат!",
  },
  you_are_a_proud: {
    en: "You are a proud people, we will be glad to sit down with you at the negotiating table.",
    uk: "Ви гордий народ, ми будемо раді сісти з вами за стіл переговорів.",
  },
  the_supreme_commander: {
    en: "The Supreme Commander of Gavakenia admits defeat and calls on",
    uk: "Верховний Командувач Гавакенії визнає свою поразку й закликає",
  },
  gavakens_na_bird: {
    en: "GAVAKENS\\nA bird-like, expressive and warlike race. Possessing a small but very powerful fleet, the Gavakens are a kind of star mercenaries for settling local conflicts. They prefer not to look for deep causes of such conflicts and fight for whoever pays more. Gavakens bear no grudges and are extremely inconstant: if they grow tired of fighting under your banner they may pull their ships out of the battle at the most decisive moment. In negotiations with Gavakens one must be extremely careful: one wrongly construed word and you have made a formidable enemy, though not for long (but long enough to wreck a couple of your colonies).",
    uk: "ГАВАКЕНИ\\nПтахоподібна, експресивна й войовнича раса. Маючи невеликий, але дуже потужний флот, гавакени є своєрідними зоряними найманцями у вирішенні локальних конфліктів. Вважають за краще не шукати глибоких причин їхнього виникнення і б'ються за того, хто більше заплатить. Гавакени не злопам'ятні й вкрай непостійні: якщо їм набридло битися під вашим стягом, вони можуть у найвирішальніший момент бою вивести свої кораблі з бою. У переговорах із гавакенами слід бути вкрай обережним: одне хибно витлумачене слово - і ви, хай і ненадовго (але досить, щоб рознести пару ваших колоній), нажили грізного ворога.",
  },
  looks_like_you: {
    en: "Looks like you guys didn't like that good Logan kick in the pants! Okay, consider yourselves lucky!",
    uk: "Схоже, вам, хлопці, не сподобався цей добрий Логанський стусан під зад! Ок, вважайте, вам пощастило!",
  },
  great_guys_mission: {
    en: "Great, guys! Mission complete, the enemy is duly punished. Now just hand over all the blockaded colonies and no problem!",
    uk: "Чудово, хлопці! Місію завершено, ворога покарано як слід. Тепер просто віддай нам усі блоковані колонії, і жодних проблем!",
  },
  no_problem_just: {
    en: "No problem. Just destroy all your ships bigger than a corvette and don't breed new ones, and everything will be peachy.",
    uk: "Жодних проблем. Усього лише знищ усі свої кораблі більші за корвет і нових не плоди, і все буде чики-пікі.",
  },
  well_then_goodbye: { en: "Well then, goodbye!", uk: "Ну, давай, бувай!" },
  oh_to_hell: {
    en: "Oh, to hell with you! Hurry up and set up coffin production, we're opening fire!",
    uk: "Та пішли ви! Швидше налагоджуйте виробництво трун, ми відкриваємо вогонь!",
  },
  looks_like_we: {
    en: "Looks like we've lost our edge! Let's shake hands and kind of apologize?",
    uk: "Схоже, ми втратили гарт! Тиснімо один одному руки й типу перепросімо?",
  },
  all_is_well: {
    en: "All is well! Long live peace throughout the world!",
    uk: "Усе гаразд! Хай живе мир у всьому світі!",
  },
  damn_you_re: {
    en: "Damn, you're greedy! But that's life, it's not your fault.",
    uk: "Ну ти й жадібний, блін! Але таке життя, ти тут не винен.",
  },
  no_way_guys: {
    en: "No way, guys, let's keep fighting!",
    uk: "Ні фіга, хлопці, давайте битися далі!",
  },
  you_re_an: {
    en: "You're an even bigger fool than we are!",
    uk: "Ти ще більший дурень, ніж ми!",
  },
  hey_guys_who: {
    en: "Hey! Guys! Who's that barging across the ancestral Logan lands?! Back off!",
    uk: "Гей! Хлопці! Хто там пре по споконвічних Логанських землях?! Назад!",
  },
  well_well_you: {
    en: "Well, well! You're the last thing we needed here, but since you come with gifts, drop by the Logan Brotherhood!",
    uk: "Оп! Саме вас нам тут і бракувало, але раз із подарунками, то залітайте на вогник до Логанського Братства!",
  },
  you_hear_that: {
    en: "You hear that! Star brothers have shown up, in peace and on a battle cruiser! Fine, come on in, and be quick!",
    uk: "Чули! Зоряні брати об'явилися, з миром і на бойовому крейсері! Гаразд, заходьте, та швидше!",
  },
  whoa_tough_guys: {
    en: "Whoa, tough guys have arrived! Come on, lads, let's beat up our brothers in mind!",
    uk: "Ого, круті завітали! А ну, братва, надаємо братам по розуму!",
  },
  what_us_we: {
    en: "What, us? We didn't mean anything... Just a figure of speech... Can't you take a joke!",
    uk: "Та ми що... Та ми нічого... Просто такий зворот мови... Жартів не розуміє!",
  },
  the_admiral_of: {
    en: "The admiral of the free Logan people speaks! Greetings to all whom we haven't seen!",
    uk: "З вами говорить адмірал вільного Логанського народу! Вітаємо всіх, кого не бачили!",
  },
  i_m_about: {
    en: "I'm about to die laughing! Where do you see an embassy, we just came out for a walk! Hand over the gifts and stop yapping!",
    uk: "Зараз я помру зі сміху! Де ви бачите посольство, ми просто погуляти вийшли! Гони подарунки й закінчуй патякати!",
  },
  down_with_all: {
    en: "Down with all those governments! Friendship is friendship, but money likes to be counted!",
    uk: "Геть усілякі там уряди! Дружба дружбою, а грошики лік люблять!",
  },
  oops_caught: { en: "Oops! Caught!", uk: "Опаньки! Нарвалися!" },
  ha_they_haven: {
    en: "Ha! They haven't learned to shoot yet, and they're still poking in. Fine, we'll listen to what you have to say, but don't take up much of our time.",
    uk: "Ха! Стріляти ще не навчилися, а все туди ж лізуть! Гаразд уже, послухаємо, що ви там можете сказати, але не раджу забирати багато часу.",
  },
  all_right_guys: {
    en: "All right guys, spill what you came with!",
    uk: "Гаразд, хлопці, викладайте, з чим завітали!",
  },
  logans_the_scraps: {
    en: "LOGANS (THE SCRAPS)\\nA race of mutants. It took shape as a nation on the political map of the galaxy comparatively recently. First contact with the Logans was made by a Magellan deep-space reconnaissance cruiser in the area of the Logan Anomaly (an abandoned galactic dump of radioactive waste). The repulsive appearance of the natives shocked the scouts so much that after this 'historic' meeting the nation that proudly called itself the Logans became known to the whole galaxy as the Scraps. Distinguished by high intelligence and increased resistance to radiation, over three hundred Earth years the Scraps built a powerful battle fleet and settled all the nearby planets considered unfit for colonisation. In 500 BNE the Scraps, allied with the Drils, attacked the border worlds of the Hobbs (a harmless race of hamsters) and, sweeping aside weak resistance, turned prosperous planets into radioactive deserts. After the Hobbs the Platans (a race of druid-mentalists) and the Kelare (an underdeveloped non-humanoid race) vanished from the list of galactic civilisations. The aggressive policy of the Scraps outraged the whole galaxy and led to the First Galactic War. In the battle at Betelgeuse the united fleet of the commonwealth utterly defeated the Logan armada and drove the Scraps back to their historic homeland, the Logan Anomaly. By the time humanity appeared on the Galactic stage, the Scraps had restored their military and economic potential and are a rather formidable opponent. Negotiations with the Scraps can only be conducted from a position of strength.",
    uk: "ЛОГАНИ (ОГРИЗКИ)\\nРаса мутантів. На політичній карті галактики сформувалася як нація порівняно недавно. Перший контакт із логанами здійснив магеланський крейсер далекої космічної розвідки в районі Логанської аномалії (занедбаного галактичного смітника радіоактивних відходів). Огидний вигляд тубільців настільки приголомшив розвідників, що після цієї 'історичної' зустрічі нація, яка гордо іменувала себе логанами, для всієї галактики стала зватися огризками. Відрізняючись високим інтелектом і підвищеною стійкістю до дії радіації, огризки протягом трьохсот земних років створили потужний бойовий флот і заселили всі довколишні планети, які вважалися непридатними для колонізації. П'ятсот років до Нової ери огризки, об'єднавшись із дрілами, атакували прикордонні світи Хоббсів (нешкідливої раси хом'яків) і, змівши слабкий опір, перетворили квітучі планети на радіоактивні пустелі. Услід за Хоббсами зі списку галактичних цивілізацій зникли Платани (раса друїдів-менталів) і Келаре (слаборозвинена нелюдська раса). Агресивна політика огризків обурила всю галактику й призвела до першої галактичної війни. У битві біля Бетельгейзе об'єднаний флот співдружності вщент розбив Логанську армаду й загнав огризків на їхню історичну батьківщину - Логанську аномалію. На момент появи на Галактичній арені людства огризки відновили свій військовий та економічний потенціал і є досить грізним противником. Переговори з огризками можна вести лише з позиції сили.",
  },
  our_hearts_are: {
    en: "Our hearts are full of sorrow. May the Blessed Ancestors have mercy on you!",
    uk: "Наші серця сповнені скорботи. Нехай Благословенні Предки змилуються над вами!",
  },
  we_regret_such: {
    en: "We regret such a cruel decision, but we are forced to submit to the will of the victor.",
    uk: "Ми шкодуємо про таке жорстоке рішення, але змушені скоритися волі переможця.",
  },
  with_great_sorrow: {
    en: "With great sorrow we reject your proposal. Soon we shall meet the Great Ancestors.",
    uk: "З великою скорботою ми відхиляємо твою пропозицію. Скоро ми зустрінемося з Великими Предками.",
  },
  we_regret_your: {
    en: "We regret your decision.",
    uk: "Ми шкодуємо про твоє рішення.",
  },
  the_control_post: {
    en: "The control post of the Magellan Confederation speaks. Unidentified ship, identify yourself!",
    uk: "Говорить контрольний пост Магеланської Конфедерації. Неопізнаний кораблю, назвіться!",
  },
  the_magellan_confederation: {
    en: "The Magellan Confederation is glad to meet brothers in mind in this galaxy forgotten by the Blessed Ancestors.",
    uk: "Магеланська Конфедерація рада зустріти в цій забутій Благословенними Предками галактиці братів по розуму.",
  },
  may_the_blessed: {
    en: "May the Blessed Ancestors forgive us! All ships in sector E2-E4, destroy the intruders!",
    uk: "Нехай Благословенні Предки вибачать нас! Усім кораблям у секторі E2-E4: знищити порушників!",
  },
  an_incurable_disease: {
    en: "An incurable disease has struck the hearts and minds of those who so resemble our Blessed Ancestors! It seems we must cleanse the galaxy of the plague...",
    uk: "Невиліковна хвороба вразила серця й розум тих, хто такий схожий на наших Благословенних Предків! Схоже, нам доведеться очистити галактику від скверни...",
  },
  an_incurable_disease_has: {
    en: "An incurable disease has struck your hearts and minds,",
    uk: "Невиліковна хвороба вразила ваші серця й розум,",
  },
  it_seems_we: {
    en: "! It seems we must cleanse the galaxy of the plague...",
    uk: "! Схоже, нам доведеться очистити галактику від скверни...",
  },
  the_second_galactic: {
    en: "The Second Galactic Coordinator of the Magellan Confederation speaks. Our fleet is conducting research in this sector! We offer our deepest apologies for violating your borders!",
    uk: "Говорить Другий Галактичний координатор Магеланської Конфедерації. Наш флот проводить у цьому секторі дослідницькі роботи! Приносимо найглибші вибачення за порушення ваших кордонів!",
  },
  we_once_again: {
    en: "We once again offer our deepest apologies! Our fleet is leaving your sector.",
    uk: "Ми ще раз приносимо найглибші вибачення! Наш флот залишає ваш сектор.",
  },
  the_blessed_ancestors: {
    en: "The Blessed Ancestors have turned away from us! We bow our heads before the victor!",
    uk: "Благословенні предки відвернулися від нас! Ми схиляємо голови перед переможцем!",
  },
  magellans_nthe_most: {
    en: "MAGELLANS\\nThe most beautiful race (by human standards) in the Galaxy. Some believe the ancestors of the Magellans are the progenitors of humanity. The Magellans themselves are sure of their divine origin: many centuries ago their ancestors were banished to this sector of the universe from the distant Magellanic cloud as punishment for terrible sins, and a day of atonement will come when a giant intergalactic fleet arrives and returns the descendants of the disgraced Magellans to their historic homeland. Whether this is true is unknown, but the Magellans are a highly technological race, especially advanced in interstellar subspace flight. In negotiations with the Magellans do not resort to threats and intimidation: even if all your promises are the plain truth, they will take it as one more step toward atonement. On the other hand, this religion suits an unscrupulous player: for the same reason the Magellans do not take offence at a traitor.",
    uk: "МАГЕЛАНЦІ\\nНайкрасивіша раса (за людськими мірками) в Галактиці. Дехто вважає, що саме предки магеланців є прабатьками людства. Самі магеланці впевнені у своєму божественному походженні: багато століть тому їхніх предків за страшні гріхи було вигнано в цей сектор всесвіту з далекої магелланової хмари, і настане день спокути, коли прилетить гігантський міжгалактичний флот і поверне нащадків опальних магеланців на їхню історичну батьківщину. Правда це чи ні - невідомо, але магеланці є високотехнологічною расою, особливо просунутою в галузі міжзоряних підпросторових перельотів. У переговорах із магеланцями не слід іти шляхом погроз і залякування: навіть якщо всі ваші обіцянки - щира правда, вони сприймуть це як ще один етап, що веде до спокути, але з іншого боку ця релігія на руку безпринципному гравцеві - магеланці з тієї ж причини не ображаються на зрадника.",
  },
  agreed_let_there: {
    en: "Agreed. Let there be peace between our peoples.",
    uk: "Згодні. Нехай буде мир між нашими народами.",
  },
  in_view_of_your: {
    en: "In view of your statement, the Supreme Commander-in-Chief of the Earth Federation has ordered all pockets of resistance suppressed!",
    uk: "У зв'язку з вашою заявою Верховний Головнокомандувач Земної Федерації віддав наказ придушити всі осередки опору!",
  },
  humanity_thanks_you: {
    en: "Humanity thanks you for the lesson! We will immediately assemble a commission to investigate the causes of our conflict.",
    uk: "Людство дякує вам за викладений урок! Ми негайно зберемо комісію для розслідування причин нашого конфлікту.",
  },
  we_have_no: {
    en: "We have no choice. The Earth Federation admits its complete defeat and proposes to create a committee for the protection of the rights of the victims of this terrible war!",
    uk: "У нас немає вибору. Земна федерація визнає свою повну поразку й пропонує створити комітет із захисту прав жертв цієї жахливої війни!",
  },
  the_earth_federation: {
    en: "The Earth Federation cannot accept such humiliating terms!",
    uk: "Земна Федерація не може прийняти таких принизливих умов!",
  },
  we_regret_your_formal: {
    en: "We regret your decision.",
    uk: "Ми шкодуємо про ваше рішення.",
  },
  earth_federation_flight: {
    en: "Earth Federation Flight Control Center speaking. Unidentified ship, identify yourself!",
    uk: "Говорить Центр Управління Польотами Земної Федерації. Неопізнаний кораблю, назвіться!",
  },
  prepare_to_receive_aboard: {
    en: "Prepare to receive aboard a customs team, an immigration officer, the spaceport chief, sanitary control, and a public relations representative!",
    uk: "Приготуйтеся прийняти на борт митну групу, чиновника міграційної служби, начальника космопорту, санітарний контроль, представника зі зв'язків із громадськістю!",
  },
  it_makes_no: {
    en: "It makes no difference! Prepare to receive aboard a customs team, an immigration officer, the spaceport chief, sanitary control, and a public relations representative!",
    uk: "Це не має значення! Приготуйтеся прийняти на борт митну групу, чиновника міграційної служби, начальника космопорту, санітарний контроль, представника зі зв'язків із громадськістю!",
  },
  the_ship_belongs: {
    en: "The ship belongs to the Earth Federation! We request that you receive a plenipotentiary ambassador to present credentials.",
    uk: "Корабель належить Земній Федерації! Просимо прийняти повноважного посла для вручення вірчих грамот.",
  },
  the_earth_federation_is: {
    en: "The Earth Federation is ready to sign all economic and political agreements with our star neighbors!",
    uk: "Земна Федерація готова підписати всі економічні та політичні угоди з нашими зоряними сусідами!",
  },
  earth_diplomacy_is: {
    en: "Earth diplomacy is not prepared to conduct negotiations in such an aggressive form! We will immediately request all regulations on this matter from the metropolis.",
    uk: "Земна дипломатія не підготовлена до ведення переговорів у такій агресивній формі! Ми негайно запросимо всі нормативні документи з цього питання з метрополії.",
  },
  humans_na_young: {
    en: "HUMANS\\nA young race that acquired interstellar travel technology by chance, as a result of a space battle in orbit of their planet.\\nThey are convinced that they are destined to be the 'galactic judges', adore all kinds of procedures and commissions, and constantly fight for the rights of some minority or other, usually to the detriment of the majority. Unpredictable in negotiations.",
    uk: "ЛЮДИ\\nМолода раса, що випадково отримала технології міжзоряних подорожей унаслідок космічної битви, яка відбулася на орбіті їхньої планети.\\nВпевнені в тому, що саме їм призначено бути 'галактичними суддями', обожнюють усілякі процедури й комісії, постійно борються за права якихось меншин, зазвичай на шкоду більшості. У переговорах непередбачувані.",
  },
  we_appeal_to_the: {
    en: "We appeal to the mercy of the Bishop of Vagalar and pray that you withdraw your mighty fleet from our colonies! We admit defeat!",
    uk: "Ми взиваємо до милосердя Єпископа Вагаларського й молимо відвести ваш могутній флот від наших колоній! Ми визнаємо свою поразку!",
  },
  there_is_no: {
    en: "There is no Lord in your soul! All we can do is pray for your accursed soul. Our fleet will immediately begin bombarding your colonies. Perhaps in the next life your soul will find peace!",
    uk: "У твоїй душі немає Господа! Єдине, що ми можемо зробити, це молитися за твою прокляту душу. Наш флот негайно розпочне бомбардування твоїх колоній. Можливо, в наступному житті твоя душа знайде спокій!",
  },
  i_fear_evil: {
    en: "I fear evil spirits have seized your soul! Our wrath cannot be described in words! The Bishop of Vagalar declares Holy War against your people!",
    uk: "Боюся, злі духи заволоділи твоєю душею! Наш гнів неможливо описати словами! Єпископ Вагаларський оголошує Священну Війну проти твого народу!",
  },
  a_curse_upon: {
    en: "A curse upon you and your sons! The Galactic Gods will curse you and evil spirits will send a plague upon you!",
    uk: "Прокляття на тебе й на твоїх синів! Галактичні Боги прокленуть тебе, а злі духи нашлють на тебе чуму!",
  },
  the_control_post_of: {
    en: "The control post of the Holy Vagalar State speaks. Unknown ship! You have invaded the territory of the blessed Vagalar land.",
    uk: "Говорить контрольний пост Священної Вагаларської держави. Невідомий кораблю! Ви вторглися на територію благословенної Вагаларської землі.",
  },
  the_bishop_of: {
    en: "! The Bishop of Vagalar blesses you and your gifts. In honor of such a momentous event a solemn prayer service will be held on all Vagalar planets!",
    uk: "! Єпископ Вагаларський благословляє вас і ваші дари. З нагоди такої визначної події на всіх планетах Вагаларських буде відслужено урочистий молебень!",
  },
  his_holiness_the: {
    en: "His Holiness the Bishop of Vagalar, lord of a thousand worlds, blesses you,",
    uk: "Його Святість Єпископ Вагаларський, володар тисяч світів, благословляє вас,",
  },
  we_eagerly_await: {
    en: "! We eagerly await the meeting, to initiate you, the lost, into the true faith!",
    uk: "! З нетерпінням чекаємо на зустріч, щоб навернути вас, заблуканих, до істинної віри!",
  },
  terrible_words_you: {
    en: "Terrible words you speak, strangers from distant worlds! But the Bishop of Vagalar says you will be forgiven, for you know not what you do! Come to your senses and speak with respect.",
    uk: "Страшні слова ви мовите, прибульці з далеких світів! Але каже Єпископ Вагаларський, що вам буде прощено, бо не відаєте, що чините! Схаменіться й говоріть із шаною.",
  },
  the_envoy_of: {
    en: "! The envoy of the Bishop of Vagalar himself speaks with you! Are you ready to meet the bearer of the true faith!",
    uk: "! З вами говорить посланець самого Єпископа Вагаларського! Чи готові ви до зустрічі з носієм істинної віри!",
  },
  our_joy_knows: {
    en: "Our joy knows no limit! The Bishop's representative is already on his way, bringing you the word of the true faith. Kneel!",
    uk: "Нашій радості немає меж! Представник Єпископа вже в дорозі й несе вам слово істинної віри. Станьте на коліна!",
  },
  the_bishop_of_vagalar: {
    en: "The Bishop of Vagalar prays for the success of our meeting! His envoy is already on his way to you,",
    uk: "Єпископ Вагаларський молиться за успіх нашої зустрічі! Його посланець уже в дорозі до вас,",
  },
  come_to_your: {
    en: "Come to your senses! You have forgotten God! The Bishop of Vagalar himself will speak to you through the voice of his envoys!",
    uk: "Опам'ятайтеся! Ви забули про Бога! Голосом посланців із вами говоритиме сам Єпископ Вагаларський!",
  },
  the_bishop_of_vagalar_and: {
    en: "The Bishop of Vagalar and his retinue request a meeting with you,",
    uk: "Єпископ Вагаларський зі своєю свитою просить про зустріч із тобою,",
  },
  vagalars_nit_is: {
    en: "VAGALARS\\nIt is very hard to say exactly whom this race descends from. Imagine an overgrown koala with six-fingered paws and silver-shimmering fur, and you have an adult Vagalar in person. One probably cannot meet a more peaceful race in the whole Galaxy. Persuading the bears into a military alliance is extremely hard. The death of any sentient being in the galaxy, even justified, is a tragedy for them. Extremely advanced medicine, biology and chemistry, incredibly agile six-fingered hands on the one hand and a spiritual understanding of all living things on the other make them the greatest bio-civilisation. Nevertheless the Vagalar battle fleet is quite formidable, and woe to the race that wrongs them. Carrying out a blood-feud ritual (even on a cosmic scale) is not considered by the Vagalars senseless killing, but a highly spiritual process of eradicating evil and contagion. In negotiations with Vagalars try not to end up in the position of a pathogenic microbe; at the same time, it is worth trying that wording on a hostile neighbour.",
    uk: "ВАГАЛАРИ\\nСказати достеменно, від кого веде своє походження ця раса, дуже складно. Уявіть собі коалу-переростка з шестипалими лапами й сріблястим хутром - і перед вами дорослий вагалар власною персоною. Мабуть, миролюбнішої раси не зустрінеш у всій Галактиці. Схилити ведмедиків до військового союзу надзвичайно складно. Загибель, навіть виправдана, будь-якої розумної істоти в галактиці для них - трагедія. Надзвичайно розвинена медицина, біологія, хімія, неймовірно рухливі шестипалі руки з одного боку і духовне розуміння всього живого з другого роблять їх найвеличнішою біоцивілізацією. Але, тим не менш, бойовий флот вагалар досить грізний, і горе расі-кривдникові. Виконання ритуалу кровної помсти (навіть у космічному масштабі) не вважається вагаларами безглуздим убивством, а є високодуховним процесом викорінення зла й зарази. У переговорах із вагаларами намагайтеся не опинитися в становищі хвороботворного мікроба; водночас до ворожо налаштованого сусіда таке формулювання застосувати варто.",
  },
  you_are_not: {
    en: "You are not without common sense,",
    uk: "Ти не позбавлений здорового глузду,",
  },
  let_there_be: {
    en: "! Let there be a feast on our planets! The Urgans are recalling their fleet!",
    uk: "! Нехай буде свято на наших планетах! Урґани відкликають свій флот!",
  },
  so_be_it_2: { en: "So be it!", uk: "Нехай буде так!" },
  what_a_loss: {
    en: "What a loss for the Galaxy! Many will die because of your impenetrable stupidity!",
    uk: "Яка втрата для Галактики! Багато хто загине через твою непробивну тупість!",
  },
  the_great_urgan: {
    en: "The Great Urgan Hegemony praises your courage and asks you to stop the invasion!",
    uk: "Велика Урґанська Гегемонія вихваляє вашу відвагу й просить припинити вторгнення!",
  },
  truly_your_words: {
    en: "Truly your words are full of kindness and compassion! The Urgans will never forget this!",
    uk: "Воістину твої слова сповнені доброти й співчуття! Урґани цього ніколи не забудуть!",
  },
  the_great_urgan_hegemony: {
    en: "The Great Urgan Hegemony rejects your proposal. Our brave fleet is strong and we have not lost faith in our hearts. We will fight!",
    uk: "Велика Урґанська Гегемонія відкидає твою пропозицію. Наш хоробрий флот сильний, і ми не втратили віри в наших серцях. Ми будемо битися!",
  },
  attention_unknown_ship: {
    en: "Attention, unknown ship! You have invaded the territory of the Great Urgan Hegemony! Answer or we attack!",
    uk: "Увага, невідомий кораблю! Ви вторглися на територію Великої Урґанської Гегемонії! Відповідайте, або ми атакуємо!",
  },
  the_freedom_loving: {
    en: "The freedom-loving Urgan people are glad to greet envoys from distant space! What help do you wish to receive from the Great Urgan nation?",
    uk: "Свободолюбний Урґанський народ радий вітати посланців із далекого космосу! Якої допомоги бажаєте ви від Великої Урґанської нації?",
  },
  we_will_gladly: {
    en: "We will gladly receive your embassy!",
    uk: "Ми з радістю приймемо ваше посольство!",
  },
  within_the_urgan: {
    en: "Within the Urgan Hegemony such a tone is not accepted, stranger. Let a sacred galactic duel judge between us.",
    uk: "У межах Урґанської Гегемонії такий тон не прийнятий, чужинцю. Нехай священна галактична дуель розсудить нас.",
  },
  truly_even_a: {
    en: "Truly even a wretched tub like your ship has nothing to fear from a defenseless planet. But we will not forget your impolite words...",
    uk: "Воістину навіть такому жалюгідному корито, як твій корабель, нічого боятися беззахисної планети. Але ми не забудемо твоїх нечемних слів...",
  },
  you_are_greeted: {
    en: "You are greeted by the bravest of the brave fleet of the Free Urgan Hegemony!",
    uk: "Вас вітає найхоробріший із найхоробріших флот Вільної Урґанської Гегемонії!",
  },
  the_free_urgan: {
    en: "The free Urgan people are glad to meet intelligent beings in so remote a part of the galaxy!",
    uk: "Вільний Урґанський народ радий зустріти розумних істот у такій віддаленій частині галактики!",
  },
  we_are_always: {
    en: "We are always glad to meet such a polite and educated race in the boundless expanses of the Universe.",
    uk: "Ми завжди раді зустріти в безкраїх просторах Всесвіту таку ввічливу й освічену расу.",
  },
  a_very_rude: {
    en: "A very rude and senseless statement. We are forced to challenge you to a Sacred galactic duel!",
    uk: "Дуже груба й безглузда заява. Ми змушені викликати вас на Священну галактичну дуель!",
  },
  we_mourn_deeply: {
    en: "We mourn deeply that creatures who conquer the stars are pitiful cowards.",
    uk: "Ми дуже сумуємо, що створіння, які підкоряють зорі, є жалюгідними боягузами.",
  },
  not_bad_for: {
    en: "Not bad for a newcomer. You will be received with honors.",
    uk: "Непогано для новачка. Вас зустрінуть із почестями.",
  },
  urgans_na_race: {
    en: "URGANS\\nA race of cold-blooded lizards. Extremely aggressive and uncompromising beings. Urgans are prolific and therefore always extremely sensitive to any infringement of their territorial interests. They are the only cold-blooded sentient beings in the explored part of the Galaxy and see in this, on the one hand, their chosenness and, on the other, a certain inferiority. Negotiating with this race is extremely hard; the Urgans see racism in almost everything, although the Galaxy has yet to meet greater racists than they are themselves.",
    uk: "УРҐАНИ\\nРаса холоднокровних ящерів. Вкрай агресивні й безкомпромісні істоти. Урґани плодючі й тому завжди надзвичайно болісно ставляться до утиску їхніх територіальних інтересів. Вони єдині представники розумних холоднокровних у дослідженій частині Галактики й бачать у цьому з одного боку свою обраність, а з другого - певну неповноцінність. Вести переговори з цією расою вкрай важко, майже в усьому урґани бачать прояв расизму. Хоча більших расистів, ніж вони самі, в галактиці ще не зустрічалося.",
  },
  nameless: { en: "Nameless", uk: "Безіменні" },
  nameless_sg: { en: "Nameless", uk: "Безіменний" },
  nameless_empire: { en: "Nameless Empire", uk: "Імперія Безіменних" },
  nameless_empire_gen: { en: "Nameless Empire", uk: "Імперії Безіменних" },
  nameless_empire_ins: { en: "Nameless Empire", uk: "Імперією Безіменних" },
  nameless_empire_acc: { en: "Nameless Empire", uk: "Імперію Безіменних" },
  sharatars: { en: "Sharatars", uk: "Шаратари" },
  sharatar_sg: { en: "Sharatar", uk: "Шаратар" },
  sharatar_empire: { en: "Sharatar Empire", uk: "Шаратарська Імперія" },
  sharatar_empire_gen: { en: "Sharatar Empire", uk: "Шаратарської Імперії" },
  sharatar_empire_ins: { en: "Sharatar Empire", uk: "Шаратарською Імперією" },
  sharatar_empire_acc: { en: "Sharatar Empire", uk: "Шаратарську Імперію" },
  erians: { en: "Erians", uk: "Еріанці" },
  erian_sg: { en: "Erian", uk: "Еріанець" },
  erian_kingdom: { en: "Erian Kingdom", uk: "Еріанське Королівство" },
  erian_kingdom_gen: { en: "Erian Kingdom", uk: "Еріанського Королівства" },
  erian_kingdom_ins: { en: "Erian Kingdom", uk: "Еріанським Королівством" },
  erian_kingdom_acc: { en: "Erian Kingdom", uk: "Еріанське Королівство" },
  drils: { en: "Drils", uk: "Дріли" },
  dril_sg: { en: "Dril", uk: "Дріл" },
  dril_duchy: { en: "Dril Duchy", uk: "Дрільське Герцогство" },
  duke_of_dril_gen: { en: "Duke of Dril", uk: "Герцога Дрільського" },
  duke_of_dril_ins: { en: "Duke of Dril", uk: "Герцогом Дрільським" },
  duke_of_dril_acc: { en: "Duke of Dril", uk: "Герцога Дрільського" },
  gavakens: { en: "Gavakens", uk: "Гавакени" },
  gavaken_sg: { en: "Gavaken", uk: "Гавакен" },
  gavakenia: { en: "Gavakenia", uk: "Гавакенія" },
  gavakenia_gen: { en: "Gavakenia", uk: "Гавакенії" },
  gavakenia_ins: { en: "Gavakenia", uk: "Гавакенією" },
  gavakenia_acc: { en: "Gavakenia", uk: "Гавакенію" },
  loganes: { en: "Loganes", uk: "Логани" },
  logan_sg: { en: "Logan", uk: "Логанин" },
  logan_brotherhood: { en: "Logan Brotherhood", uk: "Логанське Братство" },
  logan_brotherhood_gen: {
    en: "Logan Brotherhood",
    uk: "Логанського Братства",
  },
  logan_brotherhood_ins: {
    en: "Logan Brotherhood",
    uk: "Логанським Братством",
  },
  logan_brotherhood_acc: { en: "Logan Brotherhood", uk: "Логанське Братство" },
  magellans: { en: "Magellans", uk: "Магеланці" },
  magellanian_sg: { en: "Magellanian", uk: "Маґеланець" },
  magellanian_confederation: {
    en: "Magellanian Confederation",
    uk: "Маґеланська Конфедерація",
  },
  magellanian_confederation_gen: {
    en: "Magellanian Confederation",
    uk: "Маґеланської Конфедерації",
  },
  magellanian_confederation_ins: {
    en: "Magellanian Confederation",
    uk: "Маґеланською Конфедерацією",
  },
  magellanian_confederation_acc: {
    en: "Magellanian Confederation",
    uk: "Маґеланську Конфедерацію",
  },
  humans: { en: "Humans", uk: "Люди" },
  human_sg: { en: "Human", uk: "Людина" },
  earth_federation: { en: "Earth Federation", uk: "Земна Федерація" },
  earth_federation_gen: { en: "Earth Federation", uk: "Земної Федерації" },
  earth_federation_ins: { en: "Earth Federation", uk: "Земною Федерацією" },
  earth_federation_acc: { en: "Earth Federation", uk: "Земну Федерацію" },
  vagals: { en: "Vagals", uk: "Вагалари" },
  vagalar_sg: { en: "Vagalar", uk: "Вагалар" },
  holy_vagalar_state: {
    en: "Holy Vagalar State",
    uk: "Священна Вагаларська Держава",
  },
  holy_vagalar_state_gen: {
    en: "Holy Vagalar State",
    uk: "Священної Вагаларської Держави",
  },
  holy_vagalar_state_ins: {
    en: "Holy Vagalar State",
    uk: "Священною Вагаларською Державою",
  },
  holy_vagalar_state_acc: {
    en: "Holy Vagalar State",
    uk: "Священна Вагаларська Держава",
  },
  urgans: { en: "Urgans", uk: "Урґани" },
  urgan_sg: { en: "Urgan", uk: "Урґан" },
  great_urgan_hegemony: {
    en: "Great Urgan Hegemony",
    uk: "Велика Урґанська Гегемонія",
  },
  great_urgan_hegemony_gen: {
    en: "Great Urgan Hegemony",
    uk: "Великої Урґанської Гегемонії",
  },
  great_urgan_hegemony_ins: {
    en: "Great Urgan Hegemony",
    uk: "Великою Урґанською Гегемонією",
  },
  great_urgan_hegemony_acc: {
    en: "Great Urgan Hegemony",
    uk: "Велику Урґанську Гегемонію",
  },
};
