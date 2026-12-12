import { Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import History from './pages/History'
import Interview from './pages/Interview'
import Landing from './pages/Landing'
import Results from './pages/Results'
import Setup from './pages/Setup'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/setup" element={<Setup />} />
        <Route path="/interview/:id" element={<Interview />} />
        <Route path="/results/:id" element={<Results />} />
        <Route path="/history" element={<History />} />
        <Route path="*" element={<Landing />} />
      </Route>
    </Routes>
  )
}
