const nodemailer = require('nodemailer');
const fs = require('fs-extra');
const path = require('path');
require('dotenv').config();

class EmailManager {
  constructor(config) {
    this.config = config.notifications || {};
    this.transporter = null;
    this.pendingApprovals = new Map();
    this.initialized = false;
  }

  async initialize() {
    await this.setupTransporter();
    this.initialized = true;
    return this;
  }

  async setupTransporter() {
    if (!this.config.email_enabled) {
      console.log('Email notifications disabled in configuration');
      return;
    }

    // Configure email transporter based on environment
    if (process.env.SMTP_HOST) {
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: process.env.SMTP_PORT || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD
        }
      });
      
      console.log('SMTP transporter configured, checking for stored emails...');
      await this.processStoredEmails();
    } else {
      // Fallback to console logging for development
      console.log('No SMTP configuration found, email will be logged to console');
    }
  }

  async processStoredEmails() {
    try {
      const emailsDir = path.join(process.cwd(), 'logs', 'emails');
      
      if (!await fs.pathExists(emailsDir)) {
        console.log('No stored emails directory found');
        return;
      }

      const emailFiles = await fs.readdir(emailsDir);
      const storedEmails = emailFiles.filter(file => file.endsWith('.txt'));

      if (storedEmails.length === 0) {
        console.log('No stored emails to process');
        return;
      }

      console.log(`Found ${storedEmails.length} stored emails to send`);

      let sentCount = 0;
      let failedCount = 0;

      for (const emailFile of storedEmails) {
        try {
          const emailPath = path.join(emailsDir, emailFile);
          const emailContent = await fs.readFile(emailPath, 'utf8');
          
          const emailData = this.parseStoredEmail(emailContent);
          
          if (emailData) {
            await this.sendEmail(emailData.to, emailData.subject, emailData.body);
            
            // Move processed email to sent folder
            const sentDir = path.join(emailsDir, 'sent');
            await fs.ensureDir(sentDir);
            await fs.move(emailPath, path.join(sentDir, emailFile));
            
            sentCount++;
            console.log(`Sent stored email: ${emailData.subject}`);
          } else {
            console.warn(`Could not parse stored email: ${emailFile}`);
            failedCount++;
          }
        } catch (error) {
          console.error(`Error processing stored email ${emailFile}:`, error.message);
          failedCount++;
        }
      }

      console.log(`Processed stored emails: ${sentCount} sent, ${failedCount} failed`);
      
    } catch (error) {
      console.error('Error processing stored emails:', error.message);
    }
  }

  parseStoredEmail(emailContent) {
    try {
      const lines = emailContent.split('\n');
      
      let to = '';
      let subject = '';
      let bodyStart = 0;
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        
        if (line.startsWith('To: ')) {
          to = line.substring(4).trim();
        } else if (line.startsWith('Subject: ')) {
          subject = line.substring(9).trim();
        } else if (line === '') {
          bodyStart = i + 1;
          break;
        }
      }
      
      const body = lines.slice(bodyStart).join('\n').trim();
      
      if (to && subject && body) {
        return { to, subject, body };
      }
      
      return null;
    } catch (error) {
      console.error('Error parsing stored email:', error.message);
      return null;
    }
  }

  async requestApproval(task, complexityAnalysis, questions = []) {
    const approvalId = `approval_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const approvalRequest = {
      id: approvalId,
      task,
      complexityAnalysis,
      questions,
      requestedAt: new Date().toISOString(),
      status: 'pending'
    };

    this.pendingApprovals.set(approvalId, approvalRequest);

    const emailContent = this.buildApprovalEmail(approvalRequest);
    
    try {
      await this.sendEmail(emailContent);
      console.log(`Approval request sent for task: ${task.title}`);
      return approvalId;
    } catch (error) {
      console.error('Failed to send approval email:', error.message);
      throw error;
    }
  }

  async askQuestions(task, questions, context = {}) {
    const questionId = `questions_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const questionRequest = {
      id: questionId,
      task,
      questions,
      context,
      requestedAt: new Date().toISOString(),
      status: 'pending'
    };

    this.pendingApprovals.set(questionId, questionRequest);

    const emailContent = this.buildQuestionEmail(questionRequest);
    
    try {
      await this.sendEmail(emailContent);
      console.log(`Questions sent for task: ${task.title}`);
      return questionId;
    } catch (error) {
      console.error('Failed to send question email:', error.message);
      throw error;
    }
  }

  buildApprovalEmail(approvalRequest) {
    const { task, complexityAnalysis, questions } = approvalRequest;
    const { level, totalScore, factors, breakdown } = complexityAnalysis;

    let subject = `[ADS] Approval Required: ${task.title}`;
    
    let body = `# Automated Development System - Approval Required

## Task Details
- **Title**: ${task.title}
- **Type**: ${task.taskType.toUpperCase()}
- **Priority**: ${task.priority.toUpperCase()}
- **File**: ${path.basename(task.filePath)}

## Complexity Analysis
- **Level**: ${level} (Score: ${totalScore})
- **Risk Factors**: ${factors.length > 0 ? factors.join(', ') : 'None identified'}

### Complexity Breakdown
- Implementation Effort: ${Math.round(breakdown.implementation_effort)}
- Risk Level: ${Math.round(breakdown.risk_level)}  
- Testing Requirements: ${Math.round(breakdown.testing_requirements)}
- User Impact: ${Math.round(breakdown.user_impact)}

## Description
${task.description}

## Acceptance Criteria
${task.acceptanceCriteria.map((criteria, i) => `${i + 1}. ${criteria}`).join('\n')}

${questions.length > 0 ? `## Questions Requiring Input
${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}
` : ''}

## Action Required
Please reply to this email with one of the following:

- **APPROVE** - Proceed with implementation
- **REJECT** - Do not implement this task  
- **DEFER** - Postpone for manual implementation
- **MODIFY** - Request changes (include details)

${questions.length > 0 ? `
Please also provide answers to the questions above.
` : ''}

---
Approval ID: ${approvalRequest.id}
Generated by Automated Development System
Time: ${new Date().toLocaleString()}
`;

    return {
      subject,
      body,
      html: this.markdownToHtml(body)
    };
  }

  buildQuestionEmail(questionRequest) {
    const { task, questions, context } = questionRequest;

    let subject = `[ADS] Input Required: ${task.title}`;
    
    let body = `# Automated Development System - Input Required

## Task Details
- **Title**: ${task.title}
- **Type**: ${task.taskType.toUpperCase()}
- **Priority**: ${task.priority.toUpperCase()}

## Description  
${task.description}

${Object.keys(context).length > 0 ? `## Context
${Object.entries(context).map(([key, value]) => `- **${key}**: ${value}`).join('\n')}
` : ''}

## Questions
${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}

## Action Required
Please reply to this email with your answers to the questions above.

---
Question ID: ${questionRequest.id}
Generated by Automated Development System
Time: ${new Date().toLocaleString()}
`;

    return {
      subject,
      body,
      html: this.markdownToHtml(body)
    };
  }

  async sendEmail({ subject, body, html }) {
    const recipient = process.env.ADS_EMAIL_RECIPIENT || 'developer@localhost';
    const sender = process.env.ADS_EMAIL_SENDER || 'ads@localhost';

    const mailOptions = {
      from: sender,
      to: recipient,
      subject,
      text: body,
      html: html || body.replace(/\n/g, '<br>')
    };

    if (this.transporter) {
      try {
        const result = await this.transporter.sendMail(mailOptions);
        console.log('Email sent successfully:', result.messageId);
        return result;
      } catch (error) {
        console.error('SMTP Error:', error.message);
        throw error;
      }
    } else {
      // Fallback: log to console and save to file
      console.log('\n=== EMAIL NOTIFICATION ===');
      console.log(`To: ${mailOptions.to}`);
      console.log(`Subject: ${mailOptions.subject}`);
      console.log('---');
      console.log(mailOptions.text);
      console.log('=========================\n');
      
      // Also save to file for reference
      const emailDir = path.join(process.cwd(), 'logs', 'emails');
      await fs.ensureDir(emailDir);
      const emailFile = path.join(emailDir, `email_${Date.now()}.txt`);
      
      const emailContent = `To: ${mailOptions.to}
Subject: ${mailOptions.subject}
Date: ${new Date().toISOString()}

${mailOptions.text}`;
      
      await fs.writeFile(emailFile, emailContent);
      console.log(`Email saved to: ${emailFile}`);
      
      return { messageId: `console_${Date.now()}` };
    }
  }

  async processEmailReply(approvalId, response) {
    const approval = this.pendingApprovals.get(approvalId);
    if (!approval) {
      throw new Error(`Approval request not found: ${approvalId}`);
    }

    const responseUpper = response.toUpperCase().trim();
    
    let decision = 'unknown';
    if (responseUpper.includes('APPROVE')) decision = 'approved';
    else if (responseUpper.includes('REJECT')) decision = 'rejected';  
    else if (responseUpper.includes('DEFER')) decision = 'deferred';
    else if (responseUpper.includes('MODIFY')) decision = 'modify';

    approval.status = decision;
    approval.response = response;
    approval.respondedAt = new Date().toISOString();

    console.log(`Approval ${approvalId} ${decision}: ${approval.task.title}`);
    return approval;
  }

  getPendingApproval(approvalId) {
    return this.pendingApprovals.get(approvalId);
  }

  getAllPendingApprovals() {
    return Array.from(this.pendingApprovals.values())
      .filter(approval => approval.status === 'pending');
  }

  markdownToHtml(markdown) {
    // Simple markdown to HTML conversion
    return markdown
      .replace(/^# (.*$)/gm, '<h1>$1</h1>')
      .replace(/^## (.*$)/gm, '<h2>$1</h2>')
      .replace(/^### (.*$)/gm, '<h3>$1</h3>')
      .replace(/^\- (.*$)/gm, '<li>$1</li>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  }

  async sendNotification(type, message, details = {}) {
    const subject = `[ADS] ${type.toUpperCase()}: ${message}`;
    
    let body = `# Automated Development System Notification

**Type**: ${type.toUpperCase()}
**Message**: ${message}
**Time**: ${new Date().toLocaleString()}

`;

    if (Object.keys(details).length > 0) {
      body += '## Details\n';
      body += Object.entries(details)
        .map(([key, value]) => `- **${key}**: ${value}`)
        .join('\n');
    }

    try {
      await this.sendEmail({ subject, body });
      console.log(`Notification sent: ${type} - ${message}`);
    } catch (error) {
      console.error('Failed to send notification:', error.message);
    }
  }
}

module.exports = EmailManager;