const prisma = require('../prismaClient');
const { sendError } = require('../utils/registry');

// @desc    Get all faculties
// @route   GET /api/faculties
// @access  Public
exports.getAllFaculties = async (req, res) => {
  try {
    const faculties = await prisma.faculty.findMany({
      orderBy: {
        id: 'asc'
      }
    });

    res.json({
      success: true,
      count: faculties.length,
      data: faculties
    });
  } catch (error) {
    sendError(res, error, 'Error fetching faculties');
  }
};
