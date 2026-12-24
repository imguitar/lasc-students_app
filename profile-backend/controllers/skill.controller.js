const prisma = require('../prismaClient');
const { sendError } = require('../utils/registry');

// @desc    Get all master skills
// @route   GET /api/skills
// @access  Private
exports.getAllSkills = async (req, res) => {
  try {
    const { category, search } = req.query;
    const where = {};

    if (category && category.trim() !== '') {
      where.category = category.trim();
    }

    if (search && search.trim() !== '') {
      where.name = { contains: search.trim(), mode: 'insensitive' };
    }

    const skills = await prisma.skill.findMany({
      where,
      orderBy: [{ category: 'asc' }, { name: 'asc' }]
    });

    res.json({ success: true, count: skills.length, data: skills });
  } catch (error) {
    sendError(res, error, 'Error fetching skills');
  }
};

// @desc    Create new master skill
// @route   POST /api/skills
// @access  Private
exports.createSkill = async (req, res) => {
  try {
    const { name, category } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อทักษะ' });
    }

    // ชื่อทักษะไม่แยกตัวพิมพ์เล็ก/ใหญ่
    const existing = await prisma.skill.findFirst({ where: { name: { equals: name.trim(), mode: 'insensitive' } } });
    const skill = existing
      ? await prisma.skill.update({ where: { id: existing.id }, data: { category: category || undefined } })
      : await prisma.skill.create({ data: { name: name.trim(), category: category || 'other' } });

    res.status(201).json({ success: true, message: 'บันทึกทักษะสำเร็จ', data: skill });
  } catch (error) {
    sendError(res, error, 'Error creating skill');
  }
};

// @desc    Delete master skill
// @route   DELETE /api/skills/:id
// @access  Private (Admin)
exports.deleteSkill = async (req, res) => {
  try {
    await prisma.skill.delete({ where: { id: parseInt(req.params.id) } });
    res.json({ success: true, message: 'ลบทักษะสำเร็จ' });
  } catch (error) {
    sendError(res, error, 'Error deleting skill');
  }
};
