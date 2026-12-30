/* Pre-loaded authentic Gujarati mock test folders & sample upload text */
window.GYANI_SAMPLE_UPLOAD_TEXT = `Topic: સર્વનામ
1. 'હું કાલે શાળાએ જઈશ.' — આ વાક્યમાં સર્વનામ કયું છે?
A) શાળાએ
B) હું
C) કાલે
D) જઈશ
જવાબ: B
સમજૂતી: નામને બદલે વપરાતા 'હું' શબ્દને પુરુષવાચક સર્વનામ કહેવાય છે.

2. 'જે મહેનત કરે તે પાસ થાય.' — અહીં 'જે-તે' કયા પ્રકારનું સર્વનામ છે?
A) પ્રશ્નવાચક સર્વનામ
B) નિશ્ચયવાચક સર્વનામ
C) સાપેક્ષ સર્વનામ
D) અનિશ્ચિત સર્વનામ
જવાબ: C

3. નીચેનામાંથી કયું પ્રશ્નવાચક સર્વનામ છે?
A) પેલું
B) કોઈ
C) આપણે
D) કોણ
જવાબ: D

Topic: વિશેષણ
1. 'સુંદર ફૂલ ખીલ્યું છે.' — આ વાક્યમાં વિશેષણ કયું છે?
A) સુંદર
B) ફૂલ
C) ખીલ્યું
D) છે
જવાબ: A

2. 'પાંચ કિલો ઘઉં લાવ્યા.' — 'પાંચ' કયા પ્રકારનું વિશેષણ છે?
A) ગુણવાચક
B) સંખ્યાવાચક
C) સાર્વનામિક
D) પરિમાણવાચક
જવાબ: B`;

window.GYANI_SEED_DATA = function () {
  return {
    version: 1,
    settings: {
      appName: "Gyani Baba",
      gujaratiTitle: "જ્ઞાની બાબા",
      ownerName: "Gyani Baba",
      tagline: "જ્ઞાનની જ્યોત, સફળતાનો માર્ગ",
      defaultNegativeMarking: 0.25,
      defaultMarksPerQuestion: 1,
      adminEmail: "gyanibaba.admin@gmail.com",
      adminMobile: "9876543210",
      adminPin: "1234",
      customLogoDataUrl: ""
    },
    folders: [
      {
        id: "folder_sarvanam",
        name: "સર્વનામ",
        description: "ગુજરાતી વ્યાકરણ — સર્વનામના પ્રકારો અને ઉદાહરણો",
        createdAt: Date.now() - 86400000 * 3
      },
      {
        id: "folder_samas",
        name: "સમાસ",
        description: "દ્વંદ્વ, તત્પુરુષ, કર્મધારય અને બહુવ્રીહિ સમાસ",
        createdAt: Date.now() - 86400000 * 2
      },
      {
        id: "folder_history",
        name: "ગુજરાતનો ઇતિહાસ",
        description: "મહત્વના વંશો, સ્થાપત્ય અને ઐતિહાસિક ઘટનાઓ",
        createdAt: Date.now() - 86400000
      }
    ],
    tests: [
      {
        id: "test_sarvanam_1",
        folderId: "folder_sarvanam",
        title: "સર્વનામ - મોક ટેસ્ટ 1",
        durationMinutes: 10,
        marksPerQuestion: 1,
        negativeMarking: 0.25,
        createdAt: Date.now() - 86400000 * 3,
        questions: [
          {
            id: "s_q1",
            text: "નામને બદલે વપરાતા શબ્દને શું કહેવાય છે?",
            options: [
              { id: "s_q1_o1", text: "વિશેષણ", isCorrect: false },
              { id: "s_q1_o2", text: "સર્વનામ", isCorrect: true },
              { id: "s_q1_o3", text: "ક્રિયાપદ", isCorrect: false },
              { id: "s_q1_o4", text: "નિપાત", isCorrect: false }
            ],
            explanation: "નામના પુનરાવર્તનને ટાળવા નામને બદલે વપરાતા શબ્દને સર્વનામ કહે છે."
          },
          {
            id: "s_q2",
            text: "'હું, અમે, આપણે' — આ કયા પ્રકારના સર્વનામ છે?",
            options: [
              { id: "s_q2_o1", text: "પ્રથમ પુરુષવાચક સર્વનામ", isCorrect: true },
              { id: "s_q2_o2", text: "દ્વિતીય પુરુષવાચક સર્વનામ", isCorrect: false },
              { id: "s_q2_o3", text: "અનિશ્ચિત સર્વનામ", isCorrect: false },
              { id: "s_q2_o4", text: "પ્રશ્નવાચક સર્વનામ", isCorrect: false }
            ],
            explanation: "બોલનાર વ્યક્તિ પોતાના માટે 'હું, અમે, આપણે' જેવા પ્રથમ પુરુષવાચક સર્વનામ વાપરે છે."
          },
          {
            id: "s_q3",
            text: "'બહાર કોઈ આવ્યું છે.' — આ વાક્યમાં 'કોઈ' કયું સર્વનામ છે?",
            options: [
              { id: "s_q3_o1", text: "દર્શક સર્વનામ", isCorrect: false },
              { id: "s_q3_o2", text: "સાપેક્ષ સર્વનામ", isCorrect: false },
              { id: "s_q3_o3", text: "અનિશ્ચિત સર્વનામ", isCorrect: true },
              { id: "s_q3_o4", text: "સ્વવાચક સર્વનામ", isCorrect: false }
            ],
            explanation: "'કોઈ', 'કંઈ', 'અમુક' વગેરે નિશ્ચિત વ્યક્તિ કે વસ્તુ ન દર્શાવતા અનિશ્ચિત સર્વનામ છે."
          },
          {
            id: "s_q4",
            text: "'તે પોતે જ આ કામ કરશે.' — 'પોતે' કયા પ્રકારનું સર્વનામ છે?",
            options: [
              { id: "s_q4_o1", text: "પ્રશ્નવાચક સર્વનામ", isCorrect: false },
              { id: "s_q4_o2", text: "દર્શક સર્વનામ", isCorrect: false },
              { id: "s_q4_o3", text: "સંબંધવાચક સર્વનામ", isCorrect: false },
              { id: "s_q4_o4", text: "સ્વવાચક સર્વનામ", isCorrect: true }
            ],
            explanation: "પોતાની જાતનો નિર્દેશ કરવા માટે 'પોતે', 'ખુદ', 'સ્વયં' સ્વવાચક સર્વનામ વપરાય છે."
          },
          {
            id: "s_q5",
            text: "'જે વાવે તે લણે.' — અહીં 'જે-તે' કયા પ્રકારનું સર્વનામ છે?",
            options: [
              { id: "s_q5_o1", text: "સાપેક્ષ સર્વનામ", isCorrect: true },
              { id: "s_q5_o2", text: "અનિશ્ચિત સર્વનામ", isCorrect: false },
              { id: "s_q5_o3", text: "પુરુષવાચક સર્વનામ", isCorrect: false },
              { id: "s_q5_o4", text: "સ્વવાચક સર્વનામ", isCorrect: false }
            ],
            explanation: "'જે-તે', 'જેવું-તેવું', 'જ્યારે-ત્યારે' પરસ્પર સંબંધ દર્શાવતા સાપેક્ષ સર્વનામ છે."
          },
          {
            id: "s_q6",
            text: "'પેલું મકાન ઘણું ઊંચું છે.' — 'પેલું' કયું સર્વનામ છે?",
            options: [
              { id: "s_q6_o1", text: "પ્રશ્નવાચક સર્વનામ", isCorrect: false },
              { id: "s_q6_o2", text: "દર્શક (નિશ્ચયવાચક) સર્વનામ", isCorrect: true },
              { id: "s_q6_o3", text: "અનિશ્ચિત સર્વનામ", isCorrect: false },
              { id: "s_q6_o4", text: "સ્વવાચક સર્વનામ", isCorrect: false }
            ],
            explanation: "દૂરની કે નજીકની ચોક્કસ વસ્તુ દર્શાવવા 'આ', 'તે', 'પેલું' દર્શક સર્વનામ વપરાય છે."
          },
          {
            id: "s_q7",
            text: "નીચેનામાંથી કયું દ્વિતીય પુરુષવાચક સર્વનામ છે?",
            options: [
              { id: "s_q7_o1", text: "હું", isCorrect: false },
              { id: "s_q7_o2", text: "તેઓ", isCorrect: false },
              { id: "s_q7_o3", text: "તમે", isCorrect: true },
              { id: "s_q7_o4", text: "કોઈ", isCorrect: false }
            ],
            explanation: "સાંભળનાર વ્યક્તિ માટે 'તું', 'તમે', 'આપ' દ્વિતીય પુરુષવાચક સર્વનામ વપરાય છે."
          },
          {
            id: "s_q8",
            text: "'તમારું નામ શું છે?' — આ વાક્યમાં 'શું' કયું સર્વનામ છે?",
            options: [
              { id: "s_q8_o1", text: "સાપેક્ષ સર્વનામ", isCorrect: false },
              { id: "s_q8_o2", text: "નિશ્ચયવાચક સર્વનામ", isCorrect: false },
              { id: "s_q8_o3", text: "દર્શક સર્વનામ", isCorrect: false },
              { id: "s_q8_o4", text: "પ્રશ્નવાચક સર્વનામ", isCorrect: true }
            ],
            explanation: "પ્રશ્ન પૂછવા માટે વપરાતા 'કોણ', 'શું', 'ક્યું' પ્રશ્નવાચક સર્વનામ કહેવાય છે."
          }
        ]
      },
      {
        id: "test_samas_1",
        folderId: "folder_samas",
        title: "સમાસ - મોક ટેસ્ટ 1",
        durationMinutes: 8,
        marksPerQuestion: 1,
        negativeMarking: 0.25,
        createdAt: Date.now() - 86400000 * 2,
        questions: [
          {
            id: "sm_q1",
            text: "'માતાપિતા' શબ્દનો સમાસ ઓળખાવો.",
            options: [
              { id: "sm_q1_o1", text: "તત્પુરુષ સમાસ", isCorrect: false },
              { id: "sm_q1_o2", text: "દ્વંદ્વ સમાસ", isCorrect: true },
              { id: "sm_q1_o3", text: "દ્વિગુ સમાસ", isCorrect: false },
              { id: "sm_q1_o4", text: "અવ્યયીભાવ સમાસ", isCorrect: false }
            ],
            explanation: "માતા અને પિતા — બંને પદ સમાન મહત્વ ધરાવે છે, તેથી દ્વંદ્વ સમાસ."
          },
          {
            id: "sm_q2",
            text: "'નવરાત્રી' કયા સમાસનું ઉદાહરણ છે?",
            options: [
              { id: "sm_q2_o1", text: "દ્વિગુ સમાસ", isCorrect: true },
              { id: "sm_q2_o2", text: "કર્મધારય સમાસ", isCorrect: false },
              { id: "sm_q2_o3", text: "બહુવ્રીહિ સમાસ", isCorrect: false },
              { id: "sm_q2_o4", text: "દ્વંદ્વ સમાસ", isCorrect: false }
            ],
            explanation: "નવ રાત્રીઓનો સમૂહ — પ્રથમ પદ સંખ્યાવાચક હોવાથી દ્વિગુ સમાસ."
          },
          {
            id: "sm_q3",
            text: "'રાજમહેલ' શબ્દનો વિગ્રહ શું થાય?",
            options: [
              { id: "sm_q3_o1", text: "રાજા અને મહેલ", isCorrect: false },
              { id: "sm_q3_o2", text: "રાજા જેવો મહેલ", isCorrect: false },
              { id: "sm_q3_o3", text: "રાજાનો મહેલ", isCorrect: true },
              { id: "sm_q3_o4", text: "રાજા માટે મહેલ", isCorrect: false }
            ],
            explanation: "વિભક્તિ પ્રત્યય 'નો' થી જોડાયેલો હોવાથી ષષ્ઠી તત્પુરુષ સમાસ."
          },
          {
            id: "sm_q4",
            text: "'મહાદેવ' કયો સમાસ છે?",
            options: [
              { id: "sm_q4_o1", text: "દ્વિગુ સમાસ", isCorrect: false },
              { id: "sm_q4_o2", text: "દ્વંદ્વ સમાસ", isCorrect: false },
              { id: "sm_q4_o3", text: "ઉપપદ સમાસ", isCorrect: false },
              { id: "sm_q4_o4", text: "કર્મધારય સમાસ", isCorrect: true }
            ],
            explanation: "મહાન એવા દેવ — વિશેષણ અને વિશેષ્યના સંબંધથી કર્મધારય સમાસ બને છે."
          },
          {
            id: "sm_q5",
            text: "'યથાશક્તિ' શબ્દનો સમાસ જણાવો.",
            options: [
              { id: "sm_q5_o1", text: "બહુવ્રીહિ સમાસ", isCorrect: false },
              { id: "sm_q5_o2", text: "અવ્યયીભાવ સમાસ", isCorrect: true },
              { id: "sm_q5_o3", text: "તત્પુરુષ સમાસ", isCorrect: false },
              { id: "sm_q5_o4", text: "મધ્યમપદલોપી સમાસ", isCorrect: false }
            ],
            explanation: "શક્તિ પ્રમાણે — પ્રથમ પદ અવ્યય 'યથા' હોવાથી અવ્યયીભાવ સમાસ."
          },
          {
            id: "sm_q6",
            text: "'દશાનન' (દસ માથા છે જેના તે) — આ કયો સમાસ છે?",
            options: [
              { id: "sm_q6_o1", text: "બહુવ્રીહિ સમાસ", isCorrect: true },
              { id: "sm_q6_o2", text: "દ્વિગુ સમાસ", isCorrect: false },
              { id: "sm_q6_o3", text: "તત્પુરુષ સમાસ", isCorrect: false },
              { id: "sm_q6_o4", text: "દ્વંદ્વ સમાસ", isCorrect: false }
            ],
            explanation: "અહીં અન્ય પદ (રાવણ) નું મહત્વ હોવાથી બહુવ્રીહિ સમાસ છે."
          }
        ]
      },
      {
        id: "test_history_1",
        folderId: "folder_history",
        title: "ગુજરાતનો ઇતિહાસ - ટેસ્ટ 1",
        durationMinutes: 8,
        marksPerQuestion: 1,
        negativeMarking: 0.25,
        createdAt: Date.now() - 86400000,
        questions: [
          {
            id: "h_q1",
            text: "અણહિલવાડ પાટણની સ્થાપના કોણે કરી હતી?",
            options: [
              { id: "h_q1_o1", text: "મૂળરાજ સોલંકી", isCorrect: false },
              { id: "h_q1_o2", text: "વનરાજ ચાવડા", isCorrect: true },
              { id: "h_q1_o3", text: "સિદ્ધરાજ જયસિંહ", isCorrect: false },
              { id: "h_q1_o4", text: "ભીમદેવ પહેલો", isCorrect: false }
            ],
            explanation: "ઈ.સ. 746માં વનરાજ ચાવડાએ અણહિલવાડ પાટણની સ્થાપના કરી હતી."
          },
          {
            id: "h_q2",
            text: "મોઢેરાનું સૂર્યમંદિર કયા રાજાના શાસનમાં બંધાયું હતું?",
            options: [
              { id: "h_q2_o1", text: "કુમારપાળ", isCorrect: false },
              { id: "h_q2_o2", text: "કર્ણદેવ", isCorrect: false },
              { id: "h_q2_o3", text: "ભીમદેવ પહેલો", isCorrect: true },
              { id: "h_q2_o4", text: "મૂળરાજ", isCorrect: false }
            ],
            explanation: "સોલંકી વંશના રાજા ભીમદેવ પહેલાએ ઈ.સ. 1026-27માં મોઢેરાનું સૂર્યમંદિર બંધાવ્યું હતું."
          },
          {
            id: "h_q3",
            text: "અમદાવાદ શહેરની સ્થાપના કયા વર્ષે થઈ હતી?",
            options: [
              { id: "h_q3_o1", text: "1411", isCorrect: true },
              { id: "h_q3_o2", text: "1424", isCorrect: false },
              { id: "h_q3_o3", text: "1398", isCorrect: false },
              { id: "h_q3_o4", text: "1456", isCorrect: false }
            ],
            explanation: "સુલતાન અહમદ શાહે ઈ.સ. 1411માં સાબરમતી નદીના કિનારે અમદાવાદની સ્થાપના કરી."
          },
          {
            id: "h_q4",
            text: "રાણીની વાવ કયા શહેરમાં આવેલી છે?",
            options: [
              { id: "h_q4_o1", text: "વડોદરા", isCorrect: false },
              { id: "h_q4_o2", text: "જૂનાગઢ", isCorrect: false },
              { id: "h_q4_o3", text: "અમદાવાદ", isCorrect: false },
              { id: "h_q4_o4", text: "પાટણ", isCorrect: true }
            ],
            explanation: "યુનેસ્કો વર્લ્ડ હેરિટેજ સાઈટ રાણીની વાવ પાટણમાં આવેલી છે."
          },
          {
            id: "h_q5",
            text: "ગાંધીજીએ દાંડીકૂચની શરૂઆત કયા આશ્રમથી કરી હતી?",
            options: [
              { id: "h_q5_o1", text: "કોચરબ આશ્રમ", isCorrect: false },
              { id: "h_q5_o2", text: "સાબરમતી આશ્રમ", isCorrect: true },
              { id: "h_q5_o3", text: "સેવાગ્રામ આશ્રમ", isCorrect: false },
              { id: "h_q5_o4", text: "બારડોલી આશ્રમ", isCorrect: false }
            ],
            explanation: "12 માર્ચ 1930ના રોજ સાબરમતી આશ્રમથી ઐતિહાસિક દાંડીકૂચ શરૂ થઈ હતી."
          },
          {
            id: "h_q6",
            text: "ગુજરાત રાજ્યની સ્થાપના ક્યારે થઈ હતી?",
            options: [
              { id: "h_q6_o1", text: "1 મે 1960", isCorrect: true },
              { id: "h_q6_o2", text: "15 ઓગસ્ટ 1947", isCorrect: false },
              { id: "h_q6_o3", text: "26 જાન્યુઆરી 1950", isCorrect: false },
              { id: "h_q6_o4", text: "1 નવેમ્બર 1956", isCorrect: false }
            ],
            explanation: "1 મે 1960ના રોજ બૃહદ મુંબઈ રાજ્યમાંથી અલગ થઈ ગુજરાત રાજ્યની સ્થાપના થઈ."
          }
        ]
      }
    ],
    results: [],
    lastCorrectLetterMap: {}
  };
};
