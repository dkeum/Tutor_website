
import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Toaster } from "@/components/ui/sonner"
import LoggedInLayout from "./components/LoggedInLayout";


import store from "./app/store";
import { Provider } from "react-redux";

import ProtectedRoute from "./components/ProtectRoute.jsx";
import { AuthProvider } from "./hook/useAuthSession.jsx";

// import "katex/dist/katex.min.css";


const App = lazy(() => import("./App.jsx"));

// Lazy load the pages
const Contactme = lazy(() => import("./pages/Contactme"));
const About = lazy(() => import("./pages/About"));

const Waitlist = lazy(() => import("./pages/Waitlist"));
const FreeResources = lazy(() => import("./pages/FreeResources"));
const Subject = lazy(() => import("./pages/Subject"));
const ShowPersonalData = lazy(() => import("./pages/ShowPersonalData"));
const SurveyPersonalDetail = lazy(() =>
  import("./pages/SurveyPersonalDetails")
);
const SolveProblems = lazy(() => import("./pages/SolveProblems"));

const Login = lazy(() => import("./pages/Login"));

const TrackImprovement = lazy(() =>
  import("./components/userProfile/TrackImprovement")
);

const Settings = lazy(() => import("./components/userProfile/Settings"));

const Mistakes = lazy(() => import("./components/userProfile/Mistakes"));
const MistakesQuestions = lazy(() =>
  import("./components/userProfile/Mistakes_Questions")
);

const Test = lazy(() => import("./pages/Test"));

const HomeworkHelp = lazy(() => import("./pages/HomeworkHelp"));
const Donate = lazy(() => import("./pages/Donate"));
const FinalExamPrep = lazy(() => import("./pages/FinalExamPrep"));

const Pricing = lazy(() => import("./pages/Pricing"));

const Lessons = lazy(() => import("./pages/Lessons"));

const Tutors = lazy(() => import("./pages/Tutors"));
const BookTutor = lazy(() => import("./pages/BookTutor"));
const PracticeTopics = lazy(() => import("./pages/PracticeTopics"));

const PrivatePolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));

const FinalExamTest = lazy(() => import("./pages/FinalExamTest"));
const AuthCallback = lazy(() => import("./components/AuthCallback"));

const MobileUploadPage = lazy(() => import("./components/solveProblems/MobileUploadPage"))

const KnowledgeTree = lazy(() => import("./pages/KnowledgeTree"))

const StudentProgressReport = lazy(() => import("./pages/StudentProgressReport"))
const TestQuestion = lazy(() => import("./pages/TestQuestions"))

const GroupTutoringSignUp = lazy(() => import("./pages/GroupTutoringSignUp"))
const Calendar = lazy(() => import("./pages/Calendar"))

const Drill = lazy(() => import("./pages/Drill"))

const LeadSignUp = lazy(() => import("./pages/LeadSignup"))

const Assessment = lazy(() => import("./pages/Assessment"))

const AssessmentTen = lazy(() => import("./pages/AssessmentTen"))

const HomeworkGroupTutoring = lazy(() => import("./pages/HomeworkGroupTutoring"))
const ProgramOffer = lazy(() => import("./pages/ProgramOffer"))

const DrillLoggedIn = lazy(() => import("./pages/DrillLoggedIn"))
const HomeworkGroupLoggedIn = lazy(() => import("./pages/HomeWorkGroupLoggedIn"))

const DrillPerformance = lazy(() => import("./pages/DrillPerformance"))

const HomeWorkGroupLoggedInPerformance = lazy(() => import("./pages/HomeWorkGroupLoggedInPerformance"))

const TrackingLeads = lazy(() => import("./pages/TrackLeads"))

const TeachersViewDashboard = lazy(() => import("./pages/TeachersViewClassroom"))


const MyClassroomStudent = lazy(() => import("./pages/MyClassroomStudent"))

const Loader = () => (
  <div className="flex justify-center items-center h-screen">
    <Loader2 className="animate-spin w-10 h-10 text-gray-600" />
  </div>
);




createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Provider store={store}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<Loader />}>
            <Routes>
              <Route path="/free-6-weeks-transformation" element={<LeadSignUp />} />
              <Route path="/book-a-call" element={<GroupTutoringSignUp />} />
              <Route path="/auth/callback" element={<AuthCallback />} />


              <Route path="/assessment-9" element={<Assessment />} />
              <Route path="/assessment-10" element={<AssessmentTen />} />
              <Route path="/program-offer" element={<ProgramOffer />} />


              <Route path="/" element={<App />} />
              <Route path="/contact" element={<Contactme />} />

              <Route path="/calendar-booking" element={<Calendar />} />
              <Route path="/drill" element={<Drill />} />
              <Route path="/about" element={<About />} />
              <Route path="/Waitlist" element={<Waitlist />} />
              <Route path="/classes" element={<FreeResources />} />
              {/* <Route path="/freeResources/:subject" element={<Subject />} /> */}
              <Route path="/pricing" element={<Pricing />} />

              <Route path="/drill/logged-in" element={<DrillLoggedIn />} />
              <Route path="/homework/logged-in" element={<HomeworkGroupLoggedIn />} />
              <Route path="/homework/:code" element={<HomeworkGroupTutoring />} />

              <Route path="/drill/performance" element={<DrillPerformance />} />
              <Route path="/homework/logged-in/performance" element={<HomeWorkGroupLoggedInPerformance />} />

              <Route
                path="/showpersonaldata"
                element={

                  <ShowPersonalData />

                }
              />

              <Route path="/mobile-upload/:sessionId" element={<MobileUploadPage />} />

              <Route
                path="/surveypersonaldetail"
                element={<SurveyPersonalDetail />}
              />
              <Route
                path="/question/:topic"
                element={
                  <ProtectedRoute>
                    <SolveProblems />
                  </ProtectedRoute>
                }
              />


              <Route
                path="/track-leads"
                element={
                  <ProtectedRoute>
                    <TrackingLeads />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/teacher/dashboard"
                element={
                  <ProtectedRoute>
                    <LoggedInLayout bare requireSubscription={false}>
                      <TeachersViewDashboard />
                    </LoggedInLayout>
                  </ProtectedRoute>
                }
              />


              <Route path="/login" element={<Login />} />
              <Route
                path="/track-improvement"
                element={
                  <ProtectedRoute>
                    <TrackImprovement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <Settings />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/random/question/generate/image"
                element={
                  <ProtectedRoute>
                    <TestQuestion />
                  </ProtectedRoute>
                }
              />


              <Route
                path="/student-progress-report"
                element={
                  <ProtectedRoute>
                    <StudentProgressReport />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/my-classroom"
                element={
                  <ProtectedRoute>
                    <MyClassroomStudent />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/knowledge-tree"
                element={
                  <ProtectedRoute>
                    <KnowledgeTree />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/correct-mistakes"
                element={
                  <ProtectedRoute>
                    <Mistakes />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/mistakes/questions"
                element={
                  <ProtectedRoute>
                    <MistakesQuestions />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/final-exam/test"
                element={
                  <ProtectedRoute>
                    <FinalExamTest />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/random/test"
                element={
                  <ProtectedRoute>
                    <Test />
                  </ProtectedRoute>
                }
              />
              <Route path="/book-tutor" element={<BookTutor />} />
              <Route path="/lessons" element={<Lessons />} />
              <Route path="/tutors" element={<Tutors />} />
              <Route path="/practice-topics" element={<PracticeTopics />} />
              <Route path="/homework-help" element={<HomeworkHelp />} />
              <Route path="/donate" element={<Donate />} />
              <Route
                path="/final-exam-prep"
                element={
                  <ProtectedRoute>
                    <FinalExamPrep />
                  </ProtectedRoute>
                }
              />
              <Route path="/privacy-policy" element={<PrivatePolicy />} />
              <Route path="/terms-of-service" element={<TermsOfService />} />
            </Routes>
          </Suspense>
          <Toaster />
        </BrowserRouter>
      </AuthProvider>
    </Provider>
  </StrictMode>
);
