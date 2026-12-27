import { PrismaClient, RoleName, QueueStrategy, ExtensionType, IvrNodeType } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

function encryptSecret(plainText: string): string {
  const keyHex =
    process.env.ENCRYPTION_KEY ||
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const key = Buffer.from(keyHex.slice(0, 64), 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

async function main() {
  console.log('Seeding Augnexis Cloud Connect...');

  // 1. Roles
  const roleNames: RoleName[] = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'SUPERVISOR', 'AGENT'];
  const roles: Record<string, { id: string }> = {};
  for (const name of roleNames) {
    roles[name] = await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name, description: `${name.replace('_', ' ')} system role` },
    });
  }

  // 2. Default Company: Augnexis Technologies
  const company = await prisma.company.upsert({
    where: { slug: 'augnexis' },
    update: {},
    create: {
      name: 'Augnexis Technologies',
      slug: 'augnexis',
      domain: 'connect.augnexis.com',
      telephonyMode: 'INTERNAL_TESTING',
      timezone: 'Asia/Kolkata',
      maxConcurrentCalls: 50,
      recordingEnabled: true,
      recordingAnnounce: true,
      recordingRetention: 90,
      outboundEnabled: false,
      allowInternational: false,
      allowPremiumRate: false,
    },
  });

  // 3. Departments
  const deptDefs = [
    { name: 'Customer Support', code: 'SUPPORT', description: 'Primary customer assistance queue' },
    { name: 'Sales', code: 'SALES', description: 'Inbound and outbound sales inquiries' },
    { name: 'Accounts', code: 'ACCOUNTS', description: 'Billing, invoicing and payments' },
    { name: 'Executive', code: 'EXEC', description: 'Escalations and executive desk' },
  ];
  const depts: Record<string, { id: string }> = {};
  for (const d of deptDefs) {
    depts[d.code] = await prisma.department.upsert({
      where: { companyId_code: { companyId: company.id, code: d.code } },
      update: {},
      create: { companyId: company.id, ...d },
    });
  }

  // 4. Users (Super Admin, Company Admin, Supervisor)
  const adminPasswordHash = await argon2.hash('Augnexis@2026', { type: argon2.argon2id });

  const coreUsers = [
    {
      employeeId: 'SUPER001',
      fullName: 'Platform Super Admin',
      email: 'superadmin@augnexis.com',
      designation: 'Cloud Infrastructure Architect',
      roleId: roles.SUPER_ADMIN.id,
    },
    {
      employeeId: 'ADMIN001',
      fullName: 'Aarav Mehta',
      email: 'admin@augnexis.com',
      designation: 'Head of Telephony Operations',
      roleId: roles.COMPANY_ADMIN.id,
    },
    {
      employeeId: 'SUP001',
      fullName: 'Priya Sharma',
      email: 'supervisor@augnexis.com',
      designation: 'Contact Center Supervisor',
      roleId: roles.SUPERVISOR.id,
    },
  ];

  for (const u of coreUsers) {
    await prisma.user.upsert({
      where: { companyId_employeeId: { companyId: company.id, employeeId: u.employeeId } },
      update: {},
      create: {
        companyId: company.id,
        passwordHash: adminPasswordHash,
        ...u,
      },
    });
  }

  // 5. Test Customer Extension 100
  const ext100 = await prisma.extension.upsert({
    where: { companyId_number: { companyId: company.id, number: '100' } },
    update: {},
    create: {
      companyId: company.id,
      number: '100',
      displayName: 'Test Customer',
      type: ExtensionType.CUSTOMER_TEST,
    },
  });

  await prisma.sipEndpoint.upsert({
    where: { extensionId: ext100.id },
    update: {},
    create: {
      companyId: company.id,
      extensionId: ext100.id,
      endpointName: '100',
      authUsername: '100',
      authPasswordEnc: encryptSecret('AugnexisTest100!'),
      webrtcEnabled: true,
    },
  });

  // 6. Five Agents (101..105)
  const agentDefs = [
    { num: '101', empId: 'EMP101', name: 'Agent One', email: 'agent101@augnexis.com', dept: 'SUPPORT', pass: 'AugnexisAgent101!' },
    { num: '102', empId: 'EMP102', name: 'Agent Two', email: 'agent102@augnexis.com', dept: 'SUPPORT', pass: 'AugnexisAgent102!' },
    { num: '103', empId: 'EMP103', name: 'Agent Three', email: 'agent103@augnexis.com', dept: 'SUPPORT', pass: 'AugnexisAgent103!' },
    { num: '104', empId: 'EMP104', name: 'Agent Four', email: 'agent104@augnexis.com', dept: 'ACCOUNTS', pass: 'AugnexisAgent104!' },
    { num: '105', empId: 'EMP105', name: 'Agent Five', email: 'agent105@augnexis.com', dept: 'SUPPORT', pass: 'AugnexisAgent105!' },
  ];

  const createdAgents: Array<{ id: string; num: string }> = [];
  for (const a of agentDefs) {
    const user = await prisma.user.upsert({
      where: { companyId_employeeId: { companyId: company.id, employeeId: a.empId } },
      update: {},
      create: {
        companyId: company.id,
        roleId: roles.AGENT.id,
        employeeId: a.empId,
        fullName: a.name,
        email: a.email,
        designation: 'Customer Support Executive',
        passwordHash: adminPasswordHash,
      },
    });

    const ext = await prisma.extension.upsert({
      where: { companyId_number: { companyId: company.id, number: a.num } },
      update: {},
      create: {
        companyId: company.id,
        number: a.num,
        displayName: a.name,
        type: ExtensionType.AGENT,
      },
    });

    await prisma.sipEndpoint.upsert({
      where: { extensionId: ext.id },
      update: {},
      create: {
        companyId: company.id,
        extensionId: ext.id,
        endpointName: a.num,
        authUsername: a.num,
        authPasswordEnc: encryptSecret(a.pass),
        webrtcEnabled: true,
      },
    });

    const agent = await prisma.agent.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        companyId: company.id,
        userId: user.id,
        departmentId: depts[a.dept].id,
        extensionId: ext.id,
        status: 'OFFLINE',
        sipRegistered: false,
      },
    });
    createdAgents.push({ id: agent.id, num: a.num });
  }

  // 7. Queues (Default Strategy: RINGALL)
  const queueDefs = [
    { name: 'Customer Support Queue', ast: 'q-augnexis-support', dept: 'SUPPORT', strategy: QueueStrategy.RINGALL, members: ['101', '102', '103', '104', '105'] },
    { name: 'Sales Queue', ast: 'q-augnexis-sales', dept: 'SALES', strategy: QueueStrategy.RINGALL, members: ['101', '102'] },
    { name: 'Accounts Queue', ast: 'q-augnexis-accounts', dept: 'ACCOUNTS', strategy: QueueStrategy.RRMEMORY, members: ['103', '104'] },
    { name: 'Executive Desk Queue', ast: 'q-augnexis-executive', dept: 'EXEC', strategy: QueueStrategy.RINGALL, members: ['105', '101'] },
  ];

  for (const q of queueDefs) {
    const queue = await prisma.queue.upsert({
      where: { asteriskQueueName: q.ast },
      update: {},
      create: {
        companyId: company.id,
        departmentId: depts[q.dept].id,
        name: q.name,
        asteriskQueueName: q.ast,
        strategy: q.strategy,
        ringTimeout: 25,
        maxWaitTime: 300,
        maxQueueSize: 50,
        retryInterval: 5,
        wrapUpTime: 15,
        announcePosition: true,
        skipBusyAgents: true,
      },
    });

    for (const num of q.members) {
      const ag = createdAgents.find((x) => x.num === num);
      if (ag) {
        await prisma.queueMember.upsert({
          where: { queueId_agentId: { queueId: queue.id, agentId: ag.id } },
          update: {},
          create: { queueId: queue.id, agentId: ag.id, penalty: 0, paused: false },
        });
      }
    }
  }

  // 8. Default IVR Flow (Ext 1000)
  const ivrFlow = await prisma.ivrFlow.upsert({
    where: { companyId_extensionNumber: { companyId: company.id, extensionNumber: '1000' } },
    update: {},
    create: {
      companyId: company.id,
      name: 'Augnexis Main Customer Care IVR',
      description: 'Welcome menu routing to Support (1), Sales (2), Accounts (3), Executive (0)',
      extensionNumber: '1000',
      isPublished: true,
      activeVersion: 1,
      timeoutSec: 10,
      maxRetries: 3,
    },
  });

  const existingNodes = await prisma.ivrNode.count({ where: { ivrFlowId: ivrFlow.id } });
  if (existingNodes === 0) {
    await prisma.ivrNode.createMany({
      data: [
        { ivrFlowId: ivrFlow.id, nodeKey: 'n-in', type: IvrNodeType.INCOMING_CALL, label: 'Incoming Call (1000)', positionX: 250, positionY: 30, config: { did: '1000' } },
        { ivrFlowId: ivrFlow.id, nodeKey: 'n-ans', type: IvrNodeType.ANSWER_CALL, label: 'Answer Call', positionX: 250, positionY: 130, config: {} },
        { ivrFlowId: ivrFlow.id, nodeKey: 'n-welcome', type: IvrNodeType.PLAY_WELCOME, label: 'Welcome Audio', positionX: 250, positionY: 230, config: { soundPath: 'custom/augnexis-welcome', text: 'Welcome to Augnexis Technologies. Press 1 for Customer Support, 2 for Sales, 3 for Accounts, 0 for Executive.' } },
        { ivrFlowId: ivrFlow.id, nodeKey: 'n-menu', type: IvrNodeType.KEYPAD_INPUT, label: 'Main Menu DTMF', positionX: 250, positionY: 350, config: { timeout: 10, maxRetries: 3, digits: ['1', '2', '3', '0'] } },
        { ivrFlowId: ivrFlow.id, nodeKey: 'n-q-support', type: IvrNodeType.CALL_QUEUE, label: 'Customer Support Queue', positionX: 20, positionY: 510, config: { queueName: 'q-augnexis-support', department: 'Customer Support' } },
        { ivrFlowId: ivrFlow.id, nodeKey: 'n-q-sales', type: IvrNodeType.CALL_QUEUE, label: 'Sales Queue', positionX: 220, positionY: 510, config: { queueName: 'q-augnexis-sales', department: 'Sales' } },
        { ivrFlowId: ivrFlow.id, nodeKey: 'n-q-accounts', type: IvrNodeType.CALL_QUEUE, label: 'Accounts Queue', positionX: 420, positionY: 510, config: { queueName: 'q-augnexis-accounts', department: 'Accounts' } },
        { ivrFlowId: ivrFlow.id, nodeKey: 'n-q-exec', type: IvrNodeType.CALL_QUEUE, label: 'Executive Queue', positionX: 620, positionY: 510, config: { queueName: 'q-augnexis-executive', department: 'Executive' } },
      ],
    });
    await prisma.ivrConnection.createMany({
      data: [
        { ivrFlowId: ivrFlow.id, edgeKey: 'e-1', sourceNode: 'n-in', targetNode: 'n-ans', label: 'Start' },
        { ivrFlowId: ivrFlow.id, edgeKey: 'e-2', sourceNode: 'n-ans', targetNode: 'n-welcome', label: 'Answered' },
        { ivrFlowId: ivrFlow.id, edgeKey: 'e-3', sourceNode: 'n-welcome', targetNode: 'n-menu', label: 'Menu' },
        { ivrFlowId: ivrFlow.id, edgeKey: 'e-d1', sourceNode: 'n-menu', targetNode: 'n-q-support', sourceHandle: '1', label: 'Press 1' },
        { ivrFlowId: ivrFlow.id, edgeKey: 'e-d2', sourceNode: 'n-menu', targetNode: 'n-q-sales', sourceHandle: '2', label: 'Press 2' },
        { ivrFlowId: ivrFlow.id, edgeKey: 'e-d3', sourceNode: 'n-menu', targetNode: 'n-q-accounts', sourceHandle: '3', label: 'Press 3' },
        { ivrFlowId: ivrFlow.id, edgeKey: 'e-d0', sourceNode: 'n-menu', targetNode: 'n-q-exec', sourceHandle: '0', label: 'Press 0' },
      ],
    });
  }

  // 9. Standard Call Dispositions
  const dispositions = [
    { name: 'Interested', color: '#10b981', isDefault: false },
    { name: 'Not Interested', color: '#64748b', isDefault: false },
    { name: 'Follow-up Required', color: '#f59e0b', isDefault: false },
    { name: 'Resolved', color: '#059669', isDefault: true },
    { name: 'Pending', color: '#3b82f6', isDefault: false },
    { name: 'Complaint', color: '#ef4444', isDefault: false },
    { name: 'Wrong Number', color: '#94a3b8', isDefault: false },
    { name: 'Callback Requested', color: '#8b5cf6', isDefault: false },
  ];
  for (const d of dispositions) {
    await prisma.callDisposition.upsert({
      where: { companyId_name: { companyId: company.id, name: d.name } },
      update: {},
      create: { companyId: company.id, ...d },
    });
  }

  // 10. Business Hours (Asia/Kolkata, Mon-Sat open, Sun closed)
  for (let day = 0; day <= 6; day++) {
    await prisma.businessHour.upsert({
      where: { companyId_dayOfWeek: { companyId: company.id, dayOfWeek: day } },
      update: {},
      create: {
        companyId: company.id,
        dayOfWeek: day,
        isOpen: day !== 0,
        openTime: '09:00',
        closeTime: '18:30',
        lunchStart: '13:00',
        lunchEnd: '14:00',
        timezone: 'Asia/Kolkata',
        afterHoursAction: 'ANNOUNCEMENT',
      },
    });
  }

  // 11. Internal Test Customer CRM entry for extension 100
  await prisma.customer.upsert({
    where: { companyId_mobileNumber: { companyId: company.id, mobileNumber: '100' } },
    update: {},
    create: {
      companyId: company.id,
      name: 'Rohan Verma (Test Caller 100)',
      mobileNumber: '100',
      email: 'rohan.verma@example.com',
      customerCompany: 'Verma Enterprises Pvt Ltd',
      tags: ['VIP', 'Internal-Test'],
      status: 'ACTIVE',
    },
  });

  console.log('Seed complete! Login with company slug "augnexis", employeeId "ADMIN001" / "EMP101" / "SUP001" / "SUPER001", password "Augnexis@2026".');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
