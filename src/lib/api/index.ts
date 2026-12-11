// Everything that talks to Supabase, by topic: one file per kind of data.
// Screens import from '@/lib/api' and never from the files inside it.

import { emailAvailable, usernameAvailable, register, login, logout } from './auth'
import { hasSession, SIGNED_OUT_EVENT } from './client'
import { sendEmailCode, verifyEmailCode, sendResetCode, resetPassword, clearEmailVerified, sendWelcome, signInWithGoogle } from './email'
import { getProfile, updateProfile } from './profile'
import { deleteOldHealthAnswers } from './health'
import { getJobs, postJob, updateJob, getEmployerJobs, updateJobStatus, deleteJob } from './jobs'
import { applyToJob, getAppliedJobs, getMyApplications, getApplicationStage, getEmployerApplicants, updateStage } from './applications'
import { getNotifications, markNotificationsRead } from './notifications'
import { getVerification, getPwdPhoto, getVerificationQueue, reviewVerification } from './verification'
import { getHires, getResumeProof, saveSkillCheck, setHireHidden, saveResumeFile, removeResumeFile, downloadResumeFile, savePwdIdPhoto, removePwdIdPhoto, getPwdIdPhoto } from './resume'
import { scheduleInterview, cancelInterview, replyToInterview, getMyInterviews, saveReview, getTemplates, saveTemplates, messageApplicant } from './ats'
import { getConversations, createConversation, getMessages, getMessagesFor, deleteMessageForEveryone, deleteMessagesForMe, deleteConversationsForMe, sendMessage, getUnreadMessages, getInbox, getDeletedConversationJobIds, setConversationsPinned, markAllConversationsRead, markConversationRead, prepareMessageFile, getMessageFile, downloadMessageFile } from './messages'
export { MESSAGE_FILE_TYPES, MessageFileError, messagePreview, type PreparedFile } from './messages'

export { hasSession, SIGNED_OUT_EVENT, logout, emailAvailable, usernameAvailable, register, login, sendEmailCode, verifyEmailCode, sendResetCode, resetPassword, clearEmailVerified, sendWelcome, signInWithGoogle, getProfile, updateProfile, deleteOldHealthAnswers, getJobs, postJob, updateJob, getEmployerJobs, updateJobStatus, deleteJob, applyToJob, getAppliedJobs, getMyApplications, getApplicationStage, getEmployerApplicants, updateStage, getNotifications, markNotificationsRead, getConversations, createConversation, getMessages, getMessagesFor, deleteMessageForEveryone, deleteMessagesForMe, deleteConversationsForMe, sendMessage, getUnreadMessages, getInbox, getDeletedConversationJobIds, setConversationsPinned, markAllConversationsRead, markConversationRead }

export const api = {
  hasSession, SIGNED_OUT_EVENT, register, login, logout, signInWithGoogle, emailAvailable, usernameAvailable, sendEmailCode, verifyEmailCode, sendResetCode, resetPassword, clearEmailVerified, sendWelcome,
  getProfile, updateProfile,
  deleteOldHealthAnswers,
  getJobs, postJob, updateJob, getEmployerJobs, updateJobStatus, deleteJob,
  applyToJob, getAppliedJobs, getApplicationStage, getEmployerApplicants, updateStage,
  getConversations, createConversation, getMessages, sendMessage,
  getUnreadMessages, markConversationRead, markAllConversationsRead, getInbox, setConversationsPinned, getMyApplications,
  getMessagesFor, deleteMessageForEveryone, deleteMessagesForMe, deleteConversationsForMe, getDeletedConversationJobIds,
  prepareMessageFile, getMessageFile, downloadMessageFile,
  getNotifications, markNotificationsRead,
  scheduleInterview, cancelInterview, replyToInterview, getMyInterviews, saveReview, getTemplates, saveTemplates, messageApplicant,
  getVerification, getPwdPhoto, getVerificationQueue, reviewVerification,
  getHires, getResumeProof, saveSkillCheck, setHireHidden, saveResumeFile, removeResumeFile, downloadResumeFile, savePwdIdPhoto, removePwdIdPhoto, getPwdIdPhoto,
}
